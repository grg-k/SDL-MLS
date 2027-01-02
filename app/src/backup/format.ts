// The backup file, shared by the /admin screen, scripts/restore.mjs and the tests.
// No imports, so that Node can run it as it is.

export const FORMAT = 'mls-backup'
export const VERSION = 1

const G = 'groups/mls'
export const CATALOGS = [
  'inventoryCategories', 'absenceReasons', 'eventTypes', 'milestones', 'badges',
  'activityCategories', 'expenseCategories', 'programmeTypes', 'mealTypes',
]

/** Documents read one by one. */
export const SINGLES = ['platformConfig/runtime', 'platformConfig/public', 'platformConfigDrafts/current']

/**
 * Every collection that is saved. `*` stands for each document of the collection before it,
 * which must itself be listed above. The owner's own record (platformAccess) is not saved:
 * it is created by hand in the Firebase console.
 */
export const COLLECTIONS = [
  'users',
  'platformConfigVersions',
  'platformAssets',
  ...['access', 'invitations', 'audit', 'units', 'subUnits', 'directory'].map((c) => `${G}/${c}`),
  ...CATALOGS.map((c) => `${G}/catalogs/${c}/entries`),
  ...['members', 'memberDetails', 'memberTransfers', 'progression', 'sessions', 'needs', 'loans', 'announcements', 'calendarEvents', 'pictures', 'avatars'].map((c) => `${G}/${c}`),
  `${G}/announcements/*/acks`,
  `${G}/inventory`,
  ...['moves', 'photo', 'calendar', 'checks'].map((c) => `${G}/inventory/*/${c}`),
  `${G}/units/*/objectives`,
  `${G}/activities`,
  ...['documents', 'programme', 'budget', 'meals', 'tasks', 'review', 'registrations', 'private', 'file'].map((c) => `${G}/activities/*/${c}`),
  `${G}/activities/*/private/*/payments`,
  `${G}/activityTypes`,
  `${G}/activityTemplates`,
]

export type Documents = Record<string, Record<string, unknown>>
export interface Backup {
  format: typeof FORMAT
  version: number
  exportedAt: string
  documents: Documents
}

export class BackupError extends Error {}

const matches = (pattern: string, path: string[]) => {
  const parts = pattern.split('/')
  return parts.length === path.length && parts.every((p, i) => p === '*' || p === path[i])
}

export function isBackupPath(path: string) {
  if (SINGLES.includes(path)) return true
  const parts = path.split('/')
  if (parts.length % 2 !== 0 || parts.some((p) => !p || p === '.' || p === '..')) return false
  return COLLECTIONS.some((pattern) => matches(pattern, parts.slice(0, -1)))
}

const isPlain = (v: object) => Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null

/** Database values as JSON. Times become {"$time": "..."} and keep their microseconds. */
export function encode(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (Array.isArray(value)) return value.map(encode)
  if (typeof value === 'object') {
    const time = value as { seconds?: unknown; nanoseconds?: unknown }
    if (typeof time.seconds === 'number' && typeof time.nanoseconds === 'number' && !isPlain(value)) {
      return { $time: `${new Date(time.seconds * 1000).toISOString().slice(0, 19)}.${String(time.nanoseconds).padStart(9, '0')}Z` }
    }
    if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]))
  }
  // Better to stop than to save something that could not be put back.
  throw new BackupError('unsupported value')
}

/** The same value in the form the Firestore REST interface takes. */
export function toRest(value: unknown): Record<string, unknown> {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') return Number.isSafeInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toRest) } }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
    const time = (value as { $time?: unknown }).$time
    if (keys.length === 1 && typeof time === 'string') return { timestampValue: time }
    return { mapValue: { fields: fields(value as Record<string, unknown>) } }
  }
  throw new BackupError('unsupported value')
}
const fields = (data: Record<string, unknown>) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toRest(v)]))

/** Reads a file and checks all of it, so that nothing is written from a bad one. */
export function parseBackup(text: string): Backup {
  let file: Partial<Backup>
  try {
    file = JSON.parse(text) as Partial<Backup>
  } catch {
    throw new BackupError('not JSON')
  }
  if (file?.format !== FORMAT) throw new BackupError('not a backup of this site')
  if (file.version !== VERSION) throw new BackupError(`version ${String(file.version)} is not supported`)
  const documents = file.documents
  if (!documents || typeof documents !== 'object') throw new BackupError('no documents')
  for (const [path, data] of Object.entries(documents)) {
    if (!isBackupPath(path)) throw new BackupError(`unexpected document: ${path}`)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new BackupError(`empty document: ${path}`)
    toRest(data)
  }
  return file as Backup
}

/** How many documents of each collection, for a person to check. */
export function summarize(documents: Documents) {
  const counts = new Map<string, number>()
  for (const path of Object.keys(documents)) {
    const name = path.split('/').at(-2)!
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}

export interface Target {
  /** http://127.0.0.1:8080 for the emulator, https://firestore.googleapis.com for a real project. */
  host: string
  project: string
  /** "owner" for the emulator; an access token of a project administrator otherwise. */
  token: string
}

/**
 * Writes the documents back with administrator rights, which the site's rules do not give
 * to anyone. Existing documents with the same path are replaced; others are left alone.
 */
export async function restore(documents: Documents, { host, project, token }: Target, merge = false) {
  const root = `projects/${project}/databases/(default)/documents`
  const call = async (action: string, body: object) => {
    const response = await fetch(`${host}/v1/${root}:${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new BackupError(`${response.status} ${await response.text()}`)
    return (await response.json()) as { collectionIds?: string[] }
  }
  if (!merge && (await call('listCollectionIds', {})).collectionIds?.some((id) => id !== 'platformAccess')) {
    throw new BackupError('the database is not empty (use --merge to write over it)')
  }
  let writes: object[] = []
  let size = 0
  let done = 0
  const send = async () => {
    if (writes.length === 0) return
    await call('commit', { writes })
    done += writes.length
    writes = []
    size = 0
  }
  for (const [path, data] of Object.entries(documents)) {
    const write = { update: { name: `${root}/${path}`, fields: fields(data) } }
    const length = JSON.stringify(write).length
    // Requests are limited in number of writes and in size.
    if (writes.length >= 200 || size + length > 4_000_000) await send()
    writes.push(write)
    size += length
  }
  await send()
  return done
}

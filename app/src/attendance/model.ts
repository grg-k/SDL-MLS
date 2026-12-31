import type { Member } from '../members/model'

export const STATUSES = ['present', 'absent', 'late', 'excused'] as const
export type Status = (typeof STATUSES)[number] | 'unmarked'

export interface Entry {
  /** Name and sub-unit as they were that day: members can move later. */
  name: string
  subUnitId: string | null
  status: Status
  reasonId: string | null
}

export interface Sheet {
  id: string
  title: string
  /** YYYY-MM-DD */
  date: string
  type: 'meeting' | 'event'
  unitId: string
  subUnitId: string | null
  state: 'draft' | 'finalized'
  records: Record<string, Entry>
  updatedAt: number
  /** The activity this attendance was taken for. */
  activityId?: string | null
}

/** The rules cannot check each entry, so anything unexpected is read as unmarked. */
export function readEntry(value: unknown): Entry {
  const v = (value ?? {}) as Partial<Entry>
  return {
    name: typeof v.name === 'string' ? v.name : '—',
    subUnitId: typeof v.subUnitId === 'string' ? v.subUnitId : null,
    status: STATUSES.find((s) => s === v.status) ?? 'unmarked',
    reasonId: typeof v.reasonId === 'string' ? v.reasonId : null,
  }
}

export type Tally = Record<Status, number>

export function tally(entries: Iterable<Entry>): Tally {
  const count: Tally = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 }
  for (const e of entries) count[e.status]++
  return count
}

/** (Present + Late) / (Present + Late + Absent), as a whole percentage. Null when nothing counts. */
export function rate(count: Tally): number | null {
  const attended = count.present + count.late
  const total = attended + count.absent
  return total ? Math.round((100 * attended) / total) : null
}

/** Only finished sheets count in statistics. */
export const finalized = (sheets: Sheet[]) => sheets.filter((s) => s.state === 'finalized')
export const sheetsRate = (sheets: Sheet[]) => rate(tally(finalized(sheets).flatMap((s) => Object.values(s.records))))
export const memberEntries = (sheets: Sheet[], memberId: string) =>
  finalized(sheets).flatMap((s) => (s.records[memberId] ? [{ sheet: s, entry: s.records[memberId] }] : []))

export type Period = 'month' | 'quarter' | 'year'

/** First day of the period. The scout year starts on 1 September. */
export function periodStart(period: Period, today = new Date()): string {
  const day = (d: Date) => d.toISOString().slice(0, 10)
  const [y, m, d] = [today.getFullYear(), today.getMonth(), today.getDate()]
  if (period === 'month') return day(new Date(Date.UTC(y, m, d - 30)))
  if (period === 'quarter') return day(new Date(Date.UTC(y, m - 3, d)))
  return day(new Date(Date.UTC(m >= 8 ? y : y - 1, 8, 1)))
}

/** Today in the device's own time zone. */
export const today = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

/** The entries a new sheet starts with: the active members of the unit or sub-unit. */
export function newRecords(members: Member[], unitId: string, subUnitId: string | null): Record<string, Entry> {
  return Object.fromEntries(
    members
      .filter((m) => !m.archived && m.unitId === unitId && (!subUnitId || m.subUnitId === subUnitId))
      .map((m) => [m.id, { name: `${m.firstName} ${m.lastName}`, subUnitId: m.subUnitId, status: 'unmarked' as const, reasonId: null }]),
  )
}

import type { MessageKey } from '../i18n/fr'
import type { Bilingual } from '../config/schema'

/** Built-in categories and types. The owner adds or overrides them in /admin. */
export const CATEGORIES = ['camps', 'meetings', 'outings'] as const

/** Every section an activity can have, in the order shown. */
export const SECTIONS = ['programme', 'materials', 'budget', 'menu', 'participants', 'documents', 'tasks', 'bilan'] as const
export type Section = (typeof SECTIONS)[number]
/** Always on. */
export const CORE_SECTIONS: readonly Section[] = ['programme', 'materials', 'budget', 'documents']
/** Money, and the review that holds it: never shown to a CP. */
export const LEADER_SECTIONS: readonly Section[] = ['budget', 'menu', 'bilan']

export interface ActivityType {
  id: string
  category: string
  label: Bilingual
  sections: Section[]
  /** An uploaded image for the cards, or empty. */
  cover: string
  order: number
  active: boolean
}

const type = (order: number, id: string, category: string, fr: string, en: string, extra: Section[] = []): ActivityType => ({
  id,
  category,
  label: { fr, en },
  sections: SECTIONS.filter((s) => CORE_SECTIONS.includes(s) || extra.includes(s)),
  cover: '',
  order,
  active: true,
})
const CAMP: Section[] = ['menu', 'participants', 'tasks', 'bilan']

export const ACTIVITY_TYPES: ActivityType[] = [
  type(1, 'camp-ete', 'camps', 'Camp d’Été', 'Summer camp', CAMP),
  type(2, 'camp-patrouille', 'camps', 'Camp de Patrouille', 'Patrouille camp', CAMP),
  type(3, 'camp-paques', 'camps', 'Camp de Pâques', 'Easter camp', CAMP),
  type(4, 'camp-noel', 'camps', 'Camp de Noël', 'Christmas camp', CAMP),
  type(5, 'camp-formation', 'camps', 'Camp de Formation', 'Training camp', CAMP),
  type(6, 'reunion', 'meetings', 'Réunion', 'Meeting'),
  type(8, 'journee-patrouille', 'outings', 'Journée de Patrouille', 'Patrouille day', ['participants', 'tasks']),
  type(7, 'sortie', 'outings', 'Sortie', 'Outing', ['participants', 'tasks']),
]

/** The only activities a CP sees and prepares: those of their own patrouille. */
export const PATROL_TYPES = ['camp-patrouille', 'journee-patrouille']

/** Stored types replace the built-in one with the same id, and add new ones. */
export function mergeTypes(stored: ActivityType[]): ActivityType[] {
  const all = new Map(ACTIVITY_TYPES.map((t) => [t.id, t]))
  for (const t of stored) all.set(t.id, t)
  return [...all.values()].sort((a, b) => a.order - b.order)
}
/** An unknown or missing type is read as an outing. */
export const findType = (types: ActivityType[], id: string | null | undefined) => types.find((t) => t.id === id) ?? types.find((t) => t.id === 'sortie')!

export const CATEGORY_KEYS: Record<(typeof CATEGORIES)[number], MessageKey> = { camps: 'plnCamps', meetings: 'plnMeetings', outings: 'plnOutings' }
export const SECTION_KEYS: Record<Section | 'overview', MessageKey> = {
  overview: 'wsOverview',
  programme: 'wsProgramme',
  materials: 'actMaterials',
  budget: 'wsBudget',
  menu: 'wsMenu',
  participants: 'wsParticipants',
  documents: 'wsDocuments',
  tasks: 'wsTasks',
  bilan: 'wsBilan',
}

export const STATES = ['draft', 'preparation', 'scheduled', 'completed', 'cancelled'] as const
export type State = (typeof STATES)[number]
/** "Ongoing" is never stored: it follows from the dates. */
export type Status = State | 'ongoing'
export const STATUS_KEYS: Record<Status, MessageKey> = {
  draft: 'stDraft',
  preparation: 'stPreparation',
  scheduled: 'stScheduled',
  ongoing: 'stOngoing',
  completed: 'stCompleted',
  cancelled: 'stCancelled',
}

export const readState = (value: unknown): State =>
  value === 'planned' ? 'preparation' : value === 'done' ? 'completed' : (STATES.find((s) => s === value) ?? 'preparation')
/** Not finished or called off: it can still be prepared. */
export const isLive = (state: State) => state !== 'completed' && state !== 'cancelled'
/** Members can be signed up. */
export const isOpen = (state: State) => state === 'preparation' || state === 'scheduled'

export function statusOf(a: { state: State; fromDate: string; toDate: string }, today: string): Status {
  return isOpen(a.state) && a.fromDate <= today && today <= a.toDate ? 'ongoing' : a.state
}

/** The scout year starts on 1 September and is named by its first calendar year. */
export const scoutYear = (day: string) => Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) >= 9 ? 0 : 1)
export const yearLabel = (year: number) => `${year}–${year + 1}`

/** Ready sections over the switched-on ones. The Bilan comes after, so it does not count. */
export function progress(a: { sections: Section[]; ready: Section[] }) {
  const counted = SECTIONS.filter((s) => s !== 'bilan' && a.sections.includes(s))
  return { done: counted.filter((s) => a.ready.includes(s)).length, total: counted.length }
}

export const DOCUMENT_CATEGORIES = ['games', 'programme', 'songs', 'budget', 'menu', 'other'] as const
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number]
export const DOCUMENT_KEYS: Record<DocumentCategory, MessageKey> = {
  games: 'docGames',
  programme: 'docProgramme',
  songs: 'docSongs',
  budget: 'docBudget',
  menu: 'docMenu',
  other: 'docOther',
}

/** Only Google's own addresses. Who can open them is decided by Drive. The rules say the same. */
export const isDriveUrl = (url: string) => url.length <= 500 && /^https:\/\/(drive|docs)\.google\.com\/\S*$/.test(url)

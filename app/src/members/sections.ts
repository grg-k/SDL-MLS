import { isManager, isOwnerOnly, leadsUnits, type Session } from '../auth/model'
import { BRANCH_NAMES, BRANCHES, type Branch, type Sex } from './branches'

/** How a list is cut up: by branche for the group, by sous-unité for a Unité's own chiefs. */
export type Grouping = 'branch' | 'patrol' | 'none'
export const groupingFor = (session: Extract<Session, { status: 'active' }>): Grouping =>
  isManager(session) || isOwnerOnly(session) ? 'branch' : leadsUnits(session) ? 'patrol' : 'none'

/** Something that several units own together. */
export const SHARED = 'shared'
/** Where a thing belongs. `null` means the group itself: the Maîtrise de Groupe. */
export type Place = { unitId: string; subUnitId?: string | null } | null

export type Tone = 'meute' | 'troupe' | 'clan' | 'mdg' | 'none'
export interface Section<T> {
  key: string
  title: string
  tone: Tone
  items: T[]
}

export const toneOf = (type?: Branch): Tone => (type ? (type.toLowerCase() as Tone) : 'none')

interface Places {
  units: { id: string; type: Branch; sex: Sex }[]
  subUnits: { id: string; name: string }[]
}

/** The non-empty sections of a list, in branche order, the group last. Items keep their order. */
export function sections<T>(
  grouping: Grouping,
  items: T[],
  place: (item: T) => Place,
  { units, subUnits }: Places,
  labels: { wholeUnit: string; shared: string },
): Section<T>[] {
  if (grouping === 'none') return items.length ? [{ key: 'all', title: '', tone: 'none', items }] : []
  const found = new Map<string, Section<T> & { order: number }>()
  for (const item of items) {
    const at = place(item)
    const unit = units.find((u) => u.id === at?.unitId)
    let section: Omit<Section<T>, 'items'> & { order: number }
    if (!at) section = { key: 'mdg', title: 'MDG · Maîtrise de Groupe', tone: 'mdg', order: 1e6 }
    else if (at.unitId === SHARED) section = { key: SHARED, title: labels.shared, tone: 'none', order: 1e5 }
    else if (!unit) section = { key: 'unknown', title: '—', tone: 'none', order: 2e5 }
    else if (grouping === 'branch') {
      const title = BRANCHES[unit.type][unit.sex][1]
      section = { key: title, title, tone: toneOf(unit.type), order: BRANCH_NAMES.indexOf(unit.type) * 2 + (unit.sex === 'F' ? 1 : 0) }
    } else {
      const index = subUnits.findIndex((s) => s.id === at.subUnitId)
      const sub = subUnits[index]
      section = {
        key: sub ? sub.id : `whole-${unit.id}`,
        title: sub ? sub.name : labels.wholeUnit,
        tone: toneOf(unit.type),
        order: units.indexOf(unit) * 1000 + (sub ? index : 999),
      }
    }
    const existing = found.get(section.key)
    if (existing) existing.items.push(item)
    else found.set(section.key, { ...section, items: [item] })
  }
  return [...found.values()].sort((a, b) => a.order - b.order)
}

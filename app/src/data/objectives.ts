import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import type { Term } from '../activities/term'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'

/** One list each for the Unité, its haute patrouille and its chiefs. The chiefs' is not shown to a CP. */
export type Audience = 'unit' | 'haute' | 'chefs'
export const RESULTS = ['', 'reached', 'missed', 'continue'] as const
export interface Objective {
  text: string
  /** The chief concerned, as written. Empty on the other lists. */
  who: string
  result: (typeof RESULTS)[number]
}

const at = (unitId: string, year: number, term: Term, audience: Audience) => doc(db, `groups/${GROUP_ID}/units/${unitId}/objectives/${year}-${term}-${audience}`)

export function watchObjectives(unitId: string, year: number, term: Term, audience: Audience, onList: (items: Objective[]) => void, onError: () => void) {
  return onSnapshot(
    at(unitId, year, term, audience),
    // The rules cannot check each line, so anything malformed is left out.
    (d) => onList(((d.data()?.items ?? []) as Objective[]).filter((o) => typeof o?.text === 'string' && typeof o.who === 'string' && RESULTS.includes(o.result))),
    onError,
  )
}

export const saveObjectives = (uid: string, unitId: string, year: number, term: Term, audience: Audience, items: Objective[]) =>
  setDoc(at(unitId, year, term, audience), { items, updatedBy: uid, updatedAt: serverTimestamp() })

import type { Session } from '../auth/model'
import { isCp, ledUnits, leadsUnits } from '../auth/model'
import type { Branch, Sex } from './branches'

export interface Member {
  id: string
  firstName: string
  lastName: string
  unitId: string
  subUnitId: string | null
  active: boolean
  /** Calendar day, YYYY-MM-DD. */
  joinedAt: string | null
  archived: boolean
  lastTransferId: string | null
}

export interface Unit {
  id: string
  name: string
  type: Branch
  sex: Sex
  order: number
  active: boolean
}
export type SubUnit = Omit<Unit, 'type' | 'sex'> & { unitId: string; type: string }

export interface Org {
  units: Unit[]
  subUnits: SubUnit[]
}

type Active = Extract<Session, { status: 'active' }>

/** Display only: firestore.rules enforce the same limits. */
export const canEditUnit = (session: Active, unitId: string): boolean => ledUnits(session).includes(unitId)
export const canEditAnyMember = (session: Active) => leadsUnits(session)
/** A CP corrects the names of their own sous-unité, nothing else. */
export const canCorrectName = (session: Active, member: Pick<Member, 'subUnitId'>) =>
  isCp(session) && member.subUnitId !== null && session.access!.subUnitIds.includes(member.subUnitId)

export const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase()
export const nameKey = (m: { firstName: string; lastName: string }) => `${fold(m.firstName)}|${fold(m.lastName)}`

import { z } from 'zod'

export const GROUP_ID = 'mls'
export const ROLES = ['groupLeader', 'unitLeader', 'assistantUnitLeader', 'subUnitLeader'] as const
export type Role = (typeof ROLES)[number]

const ids = z.array(z.string().min(1)).max(10)

export const assignmentSchema = z
  .object({ role: z.enum(ROLES), unitIds: ids, subUnitIds: ids })
  .refine((a) => {
    if (a.role === 'groupLeader') return a.unitIds.length === 0 && a.subUnitIds.length === 0
    if (a.role === 'unitLeader' || a.role === 'assistantUnitLeader') return a.unitIds.length >= 1 && a.subUnitIds.length === 0
    return a.unitIds.length === 1 && a.subUnitIds.length >= 1
  }, 'scope does not match role')

export type Assignment = z.infer<typeof assignmentSchema>
export type Access = Assignment & { enabled: boolean }

export interface Identity {
  uid: string
  email: string
  emailVerified: boolean
  provider: string
}

export type Session =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'error' }
  | { status: 'unverified'; identity: Identity }
  | { status: 'pending'; identity: Identity }
  | { status: 'disabled'; identity: Identity }
  | { status: 'active'; identity: Identity; access: Access | null; isOwner: boolean }

/**
 * What the signed-in person may see. This mirrors firestore.rules for display
 * purposes only: the rules are what actually protect the data.
 */
export function deriveSession(identity: Identity, access: Access | null, ownerEnabled: boolean): Session {
  if (!identity.emailVerified) return { status: 'unverified', identity }
  const isOwner = ownerEnabled && identity.provider === 'google.com'
  if (isOwner) return { status: 'active', identity, access, isOwner }
  if (!access) return { status: 'pending', identity }
  if (!access.enabled) return { status: 'disabled', identity }
  return { status: 'active', identity, access, isOwner }
}

type Active = Extract<Session, { status: 'active' }>

/** The Chef de Groupe. The platform owner runs the site and its accounts, not the group's records. */
export const isManager = (s: Active) => s.access?.enabled === true && s.access.role === 'groupLeader'
/** Chef d'unité or Assistant: the only ones who change things inside a unit. */
export const leadsUnits = (s: Active) => s.access?.enabled === true && (s.access.role === 'unitLeader' || s.access.role === 'assistantUnitLeader')
export const isUnitChief = (s: Active) => s.access?.enabled === true && s.access.role === 'unitLeader'
export const isCp = (s: Active) => s.access?.enabled === true && s.access.role === 'subUnitLeader'
/** The units this person leads. */
export const ledUnits = (s: Active): string[] => (leadsUnits(s) ? s.access!.unitIds : [])
/** An owner with no role in the group sees the site's settings and accounts only. */
export const isOwnerOnly = (s: Active) => s.isOwner && !s.access?.enabled

/** Roles the signed-in person may hand out. */
export function assignableRoles(s: Active): Role[] {
  if (s.isOwner) return [...ROLES]
  if (isManager(s)) return ['unitLeader', 'assistantUnitLeader']
  return isUnitChief(s) ? ['subUnitLeader'] : []
}

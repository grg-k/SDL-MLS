import { describe, expect, it } from 'vitest'
import { assignableRoles, assignmentSchema, deriveSession, type Access, type Identity } from '../../src/auth/model'

const identity: Identity = { uid: 'u', email: 'u@example.test', emailVerified: true, provider: 'google.com' }
const leader: Access = { role: 'groupLeader', unitIds: [], subUnitIds: [], enabled: true }

describe('session state', () => {
  it('requires a verified address before anything else', () => {
    expect(deriveSession({ ...identity, emailVerified: false }, leader, true).status).toBe('unverified')
  })

  it('is pending without access and disabled when switched off', () => {
    expect(deriveSession(identity, null, false).status).toBe('pending')
    expect(deriveSession(identity, { ...leader, enabled: false }, false).status).toBe('disabled')
  })

  it('recognises the owner only through Google sign-in', () => {
    expect(deriveSession(identity, null, true)).toMatchObject({ status: 'active', isOwner: true })
    expect(deriveSession({ ...identity, provider: 'password' }, null, true).status).toBe('pending')
  })

  it('offers group leader appointment to the owner only', () => {
    const chief = deriveSession(identity, leader, false)
    const owner = deriveSession(identity, null, true)
    if (chief.status !== 'active' || owner.status !== 'active') throw new Error('expected active')
    expect(assignableRoles(chief)).not.toContain('groupLeader')
    expect(assignableRoles(owner)).toContain('groupLeader')
  })
})

describe('role scope', () => {
  it.each([
    [{ role: 'groupLeader', unitIds: [], subUnitIds: [] }, true],
    [{ role: 'unitLeader', unitIds: [], subUnitIds: [] }, false],
    [{ role: 'subUnitLeader', unitIds: ['a'], subUnitIds: ['b'] }, true],
    [{ role: 'subUnitLeader', unitIds: ['a', 'c'], subUnitIds: ['b'] }, false],
    [{ role: 'platformOwner', unitIds: [], subUnitIds: [] }, false],
  ])('%o is valid: %s', (assignment, valid) => {
    expect(assignmentSchema.safeParse(assignment).success).toBe(valid)
  })
})

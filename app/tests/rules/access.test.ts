import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-mls',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})
afterAll(() => env?.cleanup())

type Role = 'groupLeader' | 'unitLeader' | 'assistantUnitLeader' | 'subUnitLeader'
const scopes: Record<Role, { unitIds: string[]; subUnitIds: string[] }> = {
  groupLeader: { unitIds: [], subUnitIds: [] },
  unitLeader: { unitIds: ['troupe'], subUnitIds: [] },
  assistantUnitLeader: { unitIds: ['troupe'], subUnitIds: [] },
  subUnitLeader: { unitIds: ['troupe'], subUnitIds: ['aigles'] },
}
const record = (role: Role, enabled = true) => ({ role, ...scopes[role], enabled, auditId: 'seed', updatedBy: 'seed', updatedAt: new Date() })
const profile = (uid: string) => ({ displayName: uid, email: `${uid}@example.test`, language: 'fr', createdAt: new Date() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    for (const uid of ['owner', 'chief', 'unit', 'sub', 'pending', 'disabled']) await put(`users/${uid}`, profile(uid))
    await put('platformAccess/owner', { role: 'platformOwner', enabled: true })
    await put('groups/mls/access/chief', record('groupLeader'))
    await put('groups/mls/access/unit', record('unitLeader'))
    await put('groups/mls/access/sub', record('subUnitLeader'))
    await put('groups/mls/access/disabled', record('groupLeader', false))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id, type: id, order: 1, active: true })
    await put('groups/mls/subUnits/aigles', { unitId: 'troupe', name: 'Aigles', type: 'patrouille', order: 1, active: true })
    await put('groups/mls/subUnits/lions', { unitId: 'troupe', name: 'Lions', type: 'patrouille', order: 2, active: true })
    await put('groups/mls/subUnits/equipe', { unitId: 'clan', name: 'Équipe A', type: 'equipe', order: 1, active: true })
  })
})

function as(uid: string, { provider = 'password' as 'password' | 'google.com', verified = true } = {}): Firestore {
  return env
    .authenticatedContext(uid, {
      email: `${uid}@example.test`,
      email_verified: verified,
      firebase: { sign_in_provider: provider },
    })
    .firestore() as unknown as Firestore
}
const owner = () => as('owner', { provider: 'google.com' })
const anonymous = () => env.unauthenticatedContext().firestore() as unknown as Firestore

let counter = 0
/** The same batch the app writes: access document plus its audit entry. */
function grant(db: Firestore, actor: string, target: string, role: Role, over: object = {}, action = 'access.grant') {
  const auditId = `a${++counter}`
  const batch = writeBatch(db)
  batch.set(doc(db, `groups/mls/audit/${auditId}`), {
    actorUid: actor, action, entityType: 'access', entityId: target, timestamp: serverTimestamp(),
  })
  batch.set(doc(db, `groups/mls/access/${target}`), {
    role, ...scopes[role], enabled: true, auditId, updatedBy: actor, updatedAt: serverTimestamp(), ...over,
  })
  return batch.commit()
}

const invite = (db: Firestore, actor: string, email: string, role: Role) =>
  setDoc(doc(db, `groups/mls/invitations/${email}`), { role, ...scopes[role], createdBy: actor, createdAt: serverTimestamp() })

function claim(db: Firestore, uid: string, role: Role, { keepInvitation = false } = {}) {
  const batch = writeBatch(db)
  const auditId = `c${++counter}`
  batch.set(doc(db, `groups/mls/audit/${auditId}`), {
    actorUid: uid, action: 'access.claim', entityType: 'access', entityId: uid, timestamp: serverTimestamp(),
  })
  batch.set(doc(db, `groups/mls/access/${uid}`), {
    role, ...scopes[role], enabled: true, auditId, updatedBy: uid, updatedAt: serverTimestamp(),
  })
  if (!keepInvitation) batch.delete(doc(db, `groups/mls/invitations/${uid}@example.test`))
  return batch.commit()
}

describe('a Chef d’unité', () => {
  it('creates CP accounts for their own unit and nothing else', async () => {
    const db = as('unit')
    await assertSucceeds(invite(db, 'unit', 'cp@example.test', 'subUnitLeader'))
    await assertSucceeds(grant(db, 'unit', 'pending', 'subUnitLeader'))
    await assertFails(grant(db, 'unit', 'pending', 'subUnitLeader', { unitIds: ['clan'] }, 'access.update'))
    await assertFails(grant(db, 'unit', 'unit', 'unitLeader', { unitIds: ['troupe', 'clan'] }, 'access.update'))
    await assertFails(invite(db, 'unit', 'friend@example.test', 'unitLeader'))
    await assertFails(getDocs(collection(db, 'users')))
    await assertFails(getDocs(collection(db, 'groups/mls/access')))
    await assertSucceeds(getDocs(query(collection(db, 'groups/mls/access'), where('role', '==', 'subUnitLeader'), where('unitIds', '==', ['troupe']))))
    await assertSucceeds(getDocs(query(collection(db, 'groups/mls/invitations'), where('role', '==', 'subUnitLeader'), where('unitIds', '==', ['troupe']))))
    await assertFails(getDocs(query(collection(db, 'groups/mls/access'), where('role', '==', 'subUnitLeader'), where('unitIds', '==', ['clan']))))
    await assertFails(getDocs(collection(db, 'groups/mls/audit')))
  })

  it('is the only one who creates CPs: not the Chef de Groupe, nor an assistant', async () => {
    await assertFails(grant(as('chief'), 'chief', 'pending', 'subUnitLeader'))
    await assertSucceeds(grant(as('chief'), 'chief', 'pending', 'assistantUnitLeader'))
    await assertFails(grant(as('pending'), 'pending', 'disabled', 'subUnitLeader'))
  })
})

describe('people without access', () => {
  const private_ = ['users/chief', 'platformAccess/owner', 'groups/mls/access/chief', 'groups/mls/units/troupe', 'groups/mls/subUnits/aigles']

  it.each(private_)('anonymous cannot read %s', async (path) => {
    await assertFails(getDoc(doc(anonymous(), path)))
  })

  it.each(['pending', 'disabled'])('%s account cannot read or write operations', async (uid) => {
    const db = as(uid)
    await assertFails(getDoc(doc(db, 'groups/mls/units/troupe')))
    await assertFails(getDocs(collection(db, 'groups/mls/access')))
    await assertFails(getDocs(collection(db, 'users')))
    await assertFails(setDoc(doc(db, 'groups/mls/units/x'), { name: 'x', type: 'x', order: 1, active: true }))
    await assertFails(grant(db, uid, 'pending', 'unitLeader'))
  })

  it('a disabled account can still read its own record and cannot re-enable itself', async () => {
    const db = as('disabled')
    await assertSucceeds(getDoc(doc(db, 'groups/mls/access/disabled')))
    await assertFails(grant(db, 'disabled', 'disabled', 'groupLeader', {}, 'access.update'))
    await assertFails(updateDoc(doc(db, 'groups/mls/access/disabled'), { enabled: true }))
  })

  it('a pending account cannot grant itself a role', async () => {
    await assertFails(grant(as('pending'), 'pending', 'pending', 'unitLeader'))
  })

  it('an unverified address cannot use an existing role', async () => {
    await assertFails(getDoc(doc(as('chief', { verified: false }), 'groups/mls/units/troupe')))
  })
})

describe('own profile', () => {
  const fresh = (uid: string) => ({ ...profile(uid), createdAt: serverTimestamp() })

  it('is created by a verified user, with a fixed shape only', async () => {
    await assertSucceeds(setDoc(doc(as('new'), 'users/new'), fresh('new')))
    await assertFails(setDoc(doc(as('x'), 'users/x'), { ...fresh('x'), role: 'groupLeader' }))
    await assertFails(setDoc(doc(as('y'), 'users/y'), { ...fresh('y'), email: 'chief@example.test' }))
    await assertFails(setDoc(doc(as('z', { verified: false }), 'users/z'), fresh('z')))
    await assertFails(setDoc(doc(as('w'), 'users/other'), fresh('w')))
  })

  it('allows changing name and language, not the email', async () => {
    await assertSucceeds(updateDoc(doc(as('unit'), 'users/unit'), { language: 'en', displayName: 'New' }))
    await assertFails(updateDoc(doc(as('unit'), 'users/unit'), { email: 'chief@example.test' }))
    await assertFails(getDoc(doc(as('unit'), 'users/chief')))
  })
})

describe('platform owner', () => {
  it('cannot be created or altered by any client', async () => {
    for (const db of [owner(), as('chief'), as('pending')]) {
      await assertFails(setDoc(doc(db, 'platformAccess/pending'), { role: 'platformOwner', enabled: true }))
      await assertFails(deleteDoc(doc(db, 'platformAccess/owner')))
    }
  })

  it('has owner powers only through Google sign-in', async () => {
    await assertFails(getDocs(collection(as('owner'), 'users')))
    await assertSucceeds(getDocs(collection(owner(), 'users')))
  })

  it('may appoint a group leader', async () => {
    await assertSucceeds(grant(owner(), 'owner', 'pending', 'groupLeader'))
  })
})

describe('group leader', () => {
  it('manages unit and sub-unit leaders', async () => {
    await assertSucceeds(grant(as('chief'), 'chief', 'pending', 'unitLeader'))
    await assertSucceeds(grant(as('chief'), 'chief', 'unit', 'unitLeader', { enabled: false }, 'access.update'))
  })

  it('cannot appoint, demote or disable a group leader, or change their own role', async () => {
    const db = as('chief')
    await assertFails(grant(db, 'chief', 'pending', 'groupLeader'))
    await assertFails(grant(db, 'chief', 'unit', 'groupLeader', {}, 'access.update'))
    await assertFails(grant(db, 'chief', 'disabled', 'unitLeader', {}, 'access.update'))
    await assertFails(grant(db, 'chief', 'chief', 'unitLeader', {}, 'access.update'))
    await assertFails(invite(db, 'chief', 'someone@example.test', 'groupLeader'))
  })

  it('can see who the owner is, but cannot give the owner a role', async () => {
    await assertSucceeds(getDocs(collection(as('chief'), 'platformAccess')))
    await assertFails(grant(as('chief'), 'chief', 'owner', 'unitLeader'))
    await assertFails(getDocs(collection(as('unit'), 'platformAccess')))
    await assertFails(getDoc(doc(as('unit'), 'platformAccess/owner')))
  })

  it('cannot change access without an audit entry, or forge one', async () => {
    const db = as('chief')
    await assertFails(setDoc(doc(db, 'groups/mls/access/pending'), {
      role: 'unitLeader', ...scopes.unitLeader, enabled: true, auditId: 'none', updatedBy: 'chief', updatedAt: serverTimestamp(),
    }))
    await assertFails(grant(db, 'unit', 'pending', 'unitLeader'))
    await assertFails(deleteDoc(doc(db, 'groups/mls/access/unit')))
  })

  it('cannot write a malformed scope or extra fields', async () => {
    const db = as('chief')
    await assertFails(grant(db, 'chief', 'pending', 'unitLeader', { unitIds: [] }))
    await assertFails(grant(db, 'chief', 'pending', 'subUnitLeader', { unitIds: ['troupe', 'clan'] }))
    await assertFails(grant(db, 'chief', 'pending', 'unitLeader', { isOwner: true }))
    await assertFails(grant(db, 'chief', 'nobody', 'unitLeader'))
  })
})

describe.each(['sub'])('%s leader', (uid) => {
  it('cannot manage access, invitations, accounts or structure', async () => {
    const db = as(uid)
    await assertFails(grant(db, uid, 'pending', 'subUnitLeader'))
    await assertFails(grant(db, uid, uid, 'unitLeader', { unitIds: ['troupe', 'clan'] }, 'access.update'))
    await assertFails(invite(db, uid, 'friend@example.test', 'subUnitLeader'))
    await assertFails(getDocs(collection(db, 'users')))
    await assertFails(getDocs(collection(db, 'groups/mls/access')))
    await assertFails(getDocs(collection(db, 'groups/mls/audit')))
    await assertFails(setDoc(doc(db, 'groups/mls/units/new'), { name: 'n', type: 't', order: 1, active: true }))
  })

  it('cannot change or look inside another unit', async () => {
    // A unit leader sees its name, to know whose equipment can be asked for; a CP does not.
    await (uid === 'unit' ? assertSucceeds : assertFails)(getDoc(doc(as(uid), 'groups/mls/units/clan')))
    await assertFails(setDoc(doc(as(uid), 'groups/mls/units/clan'), { name: 'n', type: 't', order: 1, active: true }))
    await assertFails(getDoc(doc(as(uid), 'groups/mls/subUnits/equipe')))
  })
})

describe('scope', () => {
  it('lets a unit leader list the sub-units of their unit only', async () => {
    const all = collection(as('unit'), 'groups/mls/subUnits')
    await assertSucceeds(getDocs(query(all, where('unitId', '==', 'troupe'))))
    await assertFails(getDocs(query(all, where('unitId', '==', 'clan'))))
    await assertFails(getDocs(all))
  })

  it('limits a sub-unit leader to their own sub-unit', async () => {
    await assertSucceeds(getDoc(doc(as('sub'), 'groups/mls/units/troupe')))
    await assertSucceeds(getDoc(doc(as('sub'), 'groups/mls/subUnits/aigles')))
    await assertFails(getDoc(doc(as('sub'), 'groups/mls/subUnits/lions')))
  })

  it('stops as soon as access is disabled', async () => {
    const db = as('unit')
    await assertSucceeds(getDoc(doc(db, 'groups/mls/units/troupe')))
    await assertSucceeds(grant(as('chief'), 'chief', 'unit', 'unitLeader', { enabled: false }, 'access.update'))
    await assertFails(getDoc(doc(db, 'groups/mls/units/troupe')))
  })

  it('refuses other group ids', async () => {
    await assertFails(getDoc(doc(as('chief'), 'groups/other/units/troupe')))
  })
})

describe('invitations', () => {
  beforeEach(async () => {
    await assertSucceeds(invite(as('chief'), 'chief', 'pending@example.test', 'unitLeader'))
  })

  it('are claimed once by the invited verified address', async () => {
    await assertSucceeds(getDoc(doc(as('pending'), 'groups/mls/invitations/pending@example.test')))
    await assertSucceeds(claim(as('pending'), 'pending', 'unitLeader'))
    await assertSucceeds(getDoc(doc(as('pending'), 'groups/mls/units/troupe')))
  })

  it('cannot be claimed with a bigger role, kept for reuse, or taken by someone else', async () => {
    await assertFails(claim(as('pending'), 'pending', 'groupLeader'))
    await assertFails(claim(as('pending'), 'pending', 'unitLeader', { keepInvitation: true }))
    await assertFails(claim(as('pending', { verified: false }), 'pending', 'unitLeader'))
    await assertFails(getDoc(doc(as('other'), 'groups/mls/invitations/pending@example.test')))
    await assertFails(deleteDoc(doc(as('other'), 'groups/mls/invitations/pending@example.test')))
  })

  it('cannot be used by a disabled account to come back', async () => {
    await assertSucceeds(invite(as('chief'), 'chief', 'disabled@example.test', 'unitLeader'))
    await assertFails(claim(as('disabled'), 'disabled', 'unitLeader'))
  })
})

describe('everything not opened yet', () => {
  it.each(['groups/mls/events/e1', 'platformConfig/other'])('%s stays closed, even to the owner', async (path) => {
    await assertFails(getDoc(doc(owner(), path)))
    await assertFails(setDoc(doc(owner(), path), { a: 1 }))
  })
})

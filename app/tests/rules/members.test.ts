import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const member = (unitId: string, subUnitId: string | null, over: object = {}) => ({
  firstName: 'Fictif', lastName: 'Membre', unitId, subUnitId, active: true, joinedAt: null, archivedAt: null,
  lastTransferId: null, updatedBy: 'seed', updatedAt: new Date(), ...over,
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    const scope = (role: string, unitIds: string[], subUnitIds: string[] = []) => ({ role, unitIds, subUnitIds, enabled: true })
    await put('groups/mls/access/chief', scope('groupLeader', []))
    await put('groups/mls/access/unit', scope('unitLeader', ['troupe']))
    await put('groups/mls/access/two', scope('unitLeader', ['troupe', 'clan']))
    await put('groups/mls/access/sub', scope('subUnitLeader', ['troupe'], ['aigles']))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id, type: id, sex: 'M', order: 1, active: true })
    for (const [id, unitId] of [['aigles', 'troupe'], ['lions', 'troupe'], ['equipe', 'clan']]) {
      await put(`groups/mls/subUnits/${id}`, { unitId, name: id!, type: 't', order: 1, active: true })
    }
    await put('groups/mls/members/eagle', member('troupe', 'aigles'))
    await put('groups/mls/members/lion', member('troupe', 'lions'))
    await put('groups/mls/members/rover', member('clan', 'equipe'))
    await put('groups/mls/memberDetails/eagle', { notes: 'x', updatedBy: 'seed', updatedAt: new Date() })
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore

const at = (db: Firestore, id: string) => doc(db, `groups/mls/members/${id}`)
const all = (db: Firestore) => collection(db, 'groups/mls/members')
const written = (uid: string, unitId: string, subUnitId: string | null, over: object = {}) =>
  member(unitId, subUnitId, { updatedBy: uid, updatedAt: serverTimestamp(), ...over })

let counter = 0
function transfer(db: Firestore, uid: string, id: string, from: [string, string | null], to: [string, string | null], history = true) {
  const transferId = `t${++counter}`
  const batch = writeBatch(db)
  batch.set(at(db, id), written(uid, to[0], to[1], { lastTransferId: transferId }))
  if (history) {
    batch.set(doc(db, `groups/mls/memberTransfers/${transferId}`), {
      memberId: id, fromUnitId: from[0], fromSubUnitId: from[1], toUnitId: to[0], toSubUnitId: to[1], date: serverTimestamp(), actorUid: uid,
    })
  }
  return batch.commit()
}

describe('reading the roster', () => {
  it('gives the group leader everyone', async () => {
    await assertSucceeds(getDocs(all(as('chief'))))
  })

  it('limits a unit leader to their unit', async () => {
    await assertSucceeds(getDocs(query(all(as('unit')), where('unitId', '==', 'troupe'))))
    await assertFails(getDocs(query(all(as('unit')), where('unitId', '==', 'clan'))))
    await assertFails(getDocs(all(as('unit'))))
    await assertFails(getDoc(at(as('unit'), 'rover')))
  })

  it('limits a CP to their sub-unit, with no notes', async () => {
    await assertSucceeds(getDocs(query(all(as('sub')), where('subUnitId', '==', 'aigles'))))
    await assertFails(getDocs(query(all(as('sub')), where('subUnitId', '==', 'lions'))))
    await assertFails(getDocs(query(all(as('sub')), where('unitId', '==', 'troupe'))))
    await assertFails(getDoc(doc(as('sub'), 'groups/mls/memberDetails/eagle')))
  })

  it('keeps notes within the unit', async () => {
    await assertSucceeds(getDoc(doc(as('unit'), 'groups/mls/memberDetails/eagle')))
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'groups/mls/access/other'), { role: 'unitLeader', unitIds: ['clan'], subUnitIds: [], enabled: true }))
    await assertFails(getDoc(doc(as('other'), 'groups/mls/memberDetails/eagle')))
    await assertFails(setDoc(doc(as('other'), 'groups/mls/memberDetails/eagle'), { notes: '', updatedBy: 'other', updatedAt: serverTimestamp() }))
  })
})

describe('writing members', () => {
  it('lets a unit leader add and archive in their unit only', async () => {
    const db = as('unit')
    await assertSucceeds(setDoc(at(db, 'n1'), written('unit', 'troupe', 'lions')))
    await assertSucceeds(updateDoc(at(db, 'eagle'), { active: false, archivedAt: serverTimestamp(), updatedBy: 'unit', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(at(db, 'n2'), written('unit', 'clan', 'equipe')))
    await assertFails(updateDoc(at(db, 'rover'), { firstName: 'X', updatedBy: 'unit', updatedAt: serverTimestamp() }))
    await assertFails(deleteDoc(at(db, 'eagle')))
  })

  it('lets a CP correct names in their sous-unité and nothing else', async () => {
    const stamp = () => ({ updatedBy: 'sub', updatedAt: serverTimestamp() })
    await assertFails(setDoc(at(as('sub'), 'n'), written('sub', 'troupe', 'aigles')))
    await assertSucceeds(updateDoc(at(as('sub'), 'eagle'), { firstName: 'X', ...stamp() }))
    await assertFails(updateDoc(at(as('sub'), 'eagle'), { active: false, archivedAt: serverTimestamp(), ...stamp() }))
    await assertFails(updateDoc(at(as('sub'), 'lion'), { firstName: 'X', ...stamp() }))
  })

  it('refuses private fields, a forged author and a mismatched sub-unit', async () => {
    const db = as('two')
    await assertFails(setDoc(at(db, 'a'), written('two', 'troupe', null, { phone: '1' })))
    await assertFails(setDoc(at(db, 'b'), written('someone', 'troupe', null)))
    await assertFails(setDoc(at(db, 'c'), written('two', 'troupe', 'equipe')))
    await assertFails(setDoc(at(db, 'd'), written('two', 'nowhere', null)))
    await assertFails(setDoc(at(db, 'e'), written('two', 'troupe', null, { firstName: '' })))
  })

  it('accepts an import-sized batch', async () => {
    const db = as('unit')
    const batch = writeBatch(db)
    for (let i = 0; i < 200; i++) batch.set(at(db, `imp${i}`), written('unit', 'troupe', 'aigles'))
    await assertSucceeds(batch.commit())
  })
})

describe('transfers', () => {
  it('keeps the same member and records the move', async () => {
    await assertSucceeds(transfer(as('chief'), 'chief', 'eagle', ['troupe', 'aigles'], ['clan', 'equipe']))
    await assertSucceeds(getDocs(query(collection(as('chief'), 'groups/mls/memberTransfers'), where('memberId', '==', 'eagle'))))
  })

  it('lets a leader of both units move a member and read the history', async () => {
    await assertSucceeds(transfer(as('two'), 'two', 'eagle', ['troupe', 'aigles'], ['clan', null]))
    await assertSucceeds(getDocs(query(collection(as('two'), 'groups/mls/memberTransfers'), where('memberId', '==', 'eagle'))))
  })

  it('refuses a move without history, with false history, or out of scope', async () => {
    await assertFails(transfer(as('chief'), 'chief', 'eagle', ['troupe', 'aigles'], ['clan', null], false))
    await assertFails(transfer(as('chief'), 'chief', 'eagle', ['troupe', 'lions'], ['clan', null]))
    await assertFails(transfer(as('unit'), 'unit', 'eagle', ['troupe', 'aigles'], ['clan', null]))
    await assertFails(transfer(as('unit'), 'unit', 'rover', ['clan', 'equipe'], ['troupe', null]))
  })

  it('does not show history to a leader of another unit', async () => {
    await assertFails(getDocs(query(collection(as('unit'), 'groups/mls/memberTransfers'), where('memberId', '==', 'rover'))))
  })
})

describe('branches and names', () => {
  const unit = (type: string, name: string, sex = 'M') => ({ name, type, sex, order: 0, active: true })
  const sub = (unitId: string, type: string, name: string) => ({ unitId, type, name, order: 0, active: true })
  const unitAt = (id: string) => doc(as('chief'), `groups/mls/units/${id}`)
  // Sizaines, patrouilles and équipes are the unit chief's.
  const subAt = (id: string) => doc(as('unit'), `groups/mls/subUnits/${id}`)

  it('accepts the three branches, named after their branch', async () => {
    await assertSucceeds(setDoc(unitAt('m'), unit('Meute', 'Meute Bagheera')))
    await assertSucceeds(setDoc(unitAt('t'), unit('Troupe', 'Troupe Mousquetaires')))
    await assertSucceeds(setDoc(unitAt('c'), unit('Clan', 'Clan Horizon')))
  })

  it('needs each unit to be a boys’ or a girls’ unit', async () => {
    await assertSucceeds(setDoc(unitAt('f'), unit('Meute', 'Meute Bagheera', 'F')))
    await assertFails(setDoc(unitAt('x'), unit('Meute', 'Meute Mowgli', 'mixed')))
  })

  it('refuses another branch, a bare name or a change of branch', async () => {
    await assertFails(setDoc(unitAt('a'), unit('Ronde', 'Ronde X')))
    await assertFails(setDoc(unitAt('b'), unit('Troupe', 'Mousquetaires')))
    await assertFails(setDoc(unitAt('c'), unit('Troupe', 'Troupe  ')))
    await assertSucceeds(setDoc(unitAt('d'), unit('Meute', 'Meute Bagheera')))
    await assertFails(setDoc(unitAt('d'), unit('Troupe', 'Troupe Bagheera')))
  })

  it.each([
    ['Meute', 'Sizaine', 'Patrouille'],
    ['Troupe', 'Patrouille', 'Équipe'],
    ['Clan', 'Équipe', 'Sizaine'],
  ])('gives a %s only its own kind of sub-unit (%s)', async (branch, kind, wrong) => {
    await assertSucceeds(setDoc(unitAt('u'), unit(branch, `${branch} Essai`)))
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groups/mls/access/unit'), { role: 'unitLeader', unitIds: ['u'], subUnitIds: [], enabled: true }))
    await assertSucceeds(setDoc(subAt('ok'), sub('u', kind, `${kind} Une`)))
    await assertFails(setDoc(subAt('no'), sub('u', wrong, `${wrong} Une`)))
  })
})

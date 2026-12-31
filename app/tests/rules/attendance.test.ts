import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const ids = Array.from({ length: 40 }, (_, i) => `m${i}`)
const records = (status: string, list = ids) =>
  Object.fromEntries(list.map((id) => [id, { name: id, subUnitId: null, status, reasonId: null }]))

const session = (unitId: string, subUnitId: string | null, over: object = {}) => ({
  title: 'Réunion', date: Timestamp.fromDate(new Date('2026-12-05T12:00:00Z')), type: 'meeting', unitId, subUnitId,
  state: 'draft', rosterIds: ids, records: records('unmarked'), createdBy: 'seed', updatedBy: 'seed', updatedAt: new Date(), ...over,
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    const scope = (role: string, unitIds: string[], subUnitIds: string[] = [], enabled = true) => ({ role, unitIds, subUnitIds, enabled })
    await put('groups/mls/access/chief', scope('groupLeader', []))
    await put('groups/mls/access/unit', scope('unitLeader', ['troupe']))
    await put('groups/mls/access/other', scope('unitLeader', ['clan']))
    await put('groups/mls/access/sub', scope('subUnitLeader', ['troupe'], ['aigles']))
    await put('groups/mls/access/off', scope('unitLeader', ['troupe'], [], false))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id, type: id, sex: 'M', order: 1, active: true })
    for (const [id, unitId] of [['aigles', 'troupe'], ['lions', 'troupe']]) {
      await put(`groups/mls/subUnits/${id}`, { unitId, name: id!, type: 't', order: 1, active: true })
    }
    await put('groups/mls/sessions/whole', session('troupe', null))
    await put('groups/mls/sessions/eagles', session('troupe', 'aigles'))
    await put('groups/mls/sessions/done', session('troupe', 'aigles', { state: 'finalized' }))
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore

const at = (db: Firestore, id: string) => doc(db, `groups/mls/sessions/${id}`)
const all = (db: Firestore) => collection(db, 'groups/mls/sessions')
const stamp = (uid: string) => ({ updatedBy: uid, updatedAt: serverTimestamp() })
const fresh = (uid: string, unitId: string, subUnitId: string | null, over: object = {}) =>
  session(unitId, subUnitId, { createdBy: uid, ...stamp(uid), ...over })

describe('attendance sheets', () => {
  it('marks a whole roster of 40 in one write', async () => {
    await assertSucceeds(updateDoc(at(as('unit'), 'whole'), { records: records('present'), ...stamp('unit') }))
    await assertSucceeds(updateDoc(at(as('unit'), 'whole'), { state: 'finalized', ...stamp('unit') }))
  })

  it('lets each role create sheets only within its scope', async () => {
    await assertFails(setDoc(at(as('chief'), 'a'), fresh('chief', 'clan', null)))
    await assertSucceeds(setDoc(at(as('unit'), 'b'), fresh('unit', 'troupe', null)))
    await assertSucceeds(setDoc(at(as('sub'), 'c'), fresh('sub', 'troupe', 'aigles')))
    await assertFails(setDoc(at(as('unit'), 'd'), fresh('unit', 'clan', null)))
    await assertFails(setDoc(at(as('sub'), 'e'), fresh('sub', 'troupe', null)))
    await assertFails(setDoc(at(as('sub'), 'f'), fresh('sub', 'troupe', 'lions')))
    await assertFails(setDoc(at(as('unit'), 'g'), fresh('unit', 'troupe', null, { state: 'finalized' })))
    await assertFails(setDoc(at(as('off'), 'h'), fresh('off', 'troupe', null)))
  })

  it('refuses a sub-unit from another unit and records outside the roster', async () => {
    await assertFails(setDoc(at(as('other'), 'a'), fresh('other', 'clan', 'aigles')))
    await assertFails(setDoc(at(as('unit'), 'b'), fresh('unit', 'troupe', null, { rosterIds: ['m0'] })))
    await assertFails(updateDoc(at(as('unit'), 'whole'), { records: records('present', ['stranger']), ...stamp('unit') }))
  })

  it('keeps other units and sub-units out, in reads and lists', async () => {
    await assertFails(getDoc(at(as('other'), 'whole')))
    await assertFails(getDoc(at(as('sub'), 'whole')))
    await assertSucceeds(getDoc(at(as('sub'), 'eagles')))
    await assertFails(getDocs(all(as('unit'))))
    await assertSucceeds(getDocs(query(all(as('unit')), where('unitId', '==', 'troupe'))))
    await assertFails(getDocs(query(all(as('other')), where('unitId', '==', 'troupe'))))
    await assertSucceeds(getDocs(query(all(as('sub')), where('subUnitId', '==', 'aigles'))))
    await assertFails(getDocs(query(all(as('sub')), where('unitId', '==', 'troupe'))))
  })

  it('cannot move a sheet to another unit', async () => {
    await assertFails(updateDoc(at(as('chief'), 'whole'), { unitId: 'clan', ...stamp('chief') }))
    await assertFails(updateDoc(at(as('sub'), 'eagles'), { subUnitId: 'lions', ...stamp('sub') }))
  })

  it('freezes a finalised sheet until a unit leader reopens it', async () => {
    await assertFails(updateDoc(at(as('unit'), 'done'), { records: records('absent'), ...stamp('unit') }))
    await assertFails(updateDoc(at(as('unit'), 'done'), { state: 'draft', records: records('absent'), ...stamp('unit') }))
    await assertFails(updateDoc(at(as('sub'), 'done'), { state: 'draft', ...stamp('sub') }))
    await assertSucceeds(updateDoc(at(as('unit'), 'done'), { state: 'draft', ...stamp('unit') }))
    await assertSucceeds(updateDoc(at(as('sub'), 'done'), { records: records('absent'), ...stamp('sub') }))
  })

  it('deletes drafts only, and not by a CP', async () => {
    await assertFails(deleteDoc(at(as('unit'), 'done')))
    await assertFails(deleteDoc(at(as('sub'), 'eagles')))
    await assertFails(deleteDoc(at(as('other'), 'whole')))
    await assertSucceeds(deleteDoc(at(as('unit'), 'whole')))
  })
})

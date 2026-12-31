import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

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
    await put('groups/mls/members/kid', { unitId: 'troupe', subUnitId: 'aigles' })
    await put('groups/mls/members/lion', { unitId: 'troupe', subUnitId: 'lions' })
    for (const id of ['promesse', 'second']) await put(`groups/mls/catalogs/milestones/entries/${id}`, { active: true })
    await put('groups/mls/catalogs/milestones/entries/retired', { active: false })
    await put('groups/mls/catalogs/badges/entries/bdc', { active: true })
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore

const at = (db: Firestore, id = 'kid') => doc(db, `groups/mls/progression/${id}`)
const past = Timestamp.fromDate(new Date('2025-05-01T12:00:00Z'))
const record = (uid: string, over: object = {}) => ({
  status: 'awarded', awardDate: past, unitId: 'troupe', subUnitId: 'aigles', by: uid, at: serverTimestamp(), ...over,
})
const sheet = (uid: string, over: object = {}) => ({
  milestones: { promesse: record(uid) }, badges: {}, lastCatalog: 'milestones', lastEntry: 'promesse',
  updatedBy: uid, updatedAt: serverTimestamp(), ...over,
})

describe('progression', () => {
  it('lets only those who lead the unit record awards', async () => {
    await assertFails(setDoc(at(as('other')), sheet('other')))
    await assertFails(setDoc(at(as('sub')), sheet('sub')))
    await assertFails(setDoc(at(as('off')), sheet('off')))
    await assertSucceeds(setDoc(at(as('unit')), sheet('unit')))
    await assertFails(setDoc(at(as('chief'), 'lion'), sheet('chief', { milestones: { promesse: record('chief', { subUnitId: 'lions' }) } })))
  })

  it('limits reading to the member’s current unit, and a CP to their sous-unité', async () => {
    await assertSucceeds(getDoc(at(as('unit'))))
    await assertSucceeds(getDoc(at(as('sub'))))
    await assertFails(getDoc(at(as('sub'), 'lion')))
    await assertFails(getDoc(at(as('other'))))
    await assertFails(getDocs(collection(as('unit'), 'groups/mls/progression')))
    await assertSucceeds(getDocs(collection(as('chief'), 'groups/mls/progression')))
  })

  it('checks the entry being written', async () => {
    const bad = (over: object) => setDoc(at(as('unit')), sheet('unit', { milestones: { promesse: record('unit', over) } }))
    await assertFails(bad({ unitId: 'clan' }))
    await assertFails(bad({ by: 'chief' }))
    await assertFails(bad({ at: past }))
    await assertFails(bad({ awardDate: null }))
    await assertFails(bad({ status: 'inProgress' }))
    await assertFails(bad({ awardDate: Timestamp.fromDate(new Date(Date.now() + 5 * 86400000)) }))
    await assertFails(bad({ extra: 1 }))
    await assertSucceeds(bad({ status: 'inProgress', awardDate: null }))
  })

  it('refuses unknown or retired entries', async () => {
    for (const id of ['nothing', 'retired']) {
      await assertFails(setDoc(at(as('unit')), sheet('unit', { milestones: { [id]: record('unit') }, lastEntry: id })))
    }
  })

  it('changes one entry at a time and leaves the others alone', async () => {
    await assertSucceeds(setDoc(at(as('unit')), sheet('unit')))
    const stored = (await getDoc(at(as('unit')))).data()!
    const next = (over: object) => ({ ...sheet('unit'), milestones: stored.milestones, ...over })
    // Removing or rewriting an entry other than the named one.
    await assertFails(setDoc(at(as('unit')), next({ milestones: {}, badges: { bdc: record('unit') }, lastCatalog: 'badges', lastEntry: 'bdc' })))
    await assertFails(setDoc(at(as('unit')), next({ milestones: { second: record('unit') }, lastEntry: 'second' })))
    await assertSucceeds(setDoc(at(as('unit')), next({ badges: { bdc: record('unit') }, lastCatalog: 'badges', lastEntry: 'bdc' })))
    const both = (await getDoc(at(as('unit')))).data()!
    await assertSucceeds(setDoc(at(as('unit')), next({ milestones: {}, badges: both.badges })))
    await assertFails(deleteDoc(at(as('chief'))))
  })
})

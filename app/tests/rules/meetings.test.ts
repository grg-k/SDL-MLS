import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const list = (uid: string) => ({ items: [{ text: 'Objectif', who: '', result: '' }], updatedBy: uid, updatedAt: serverTimestamp() })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    const scope = (role: string, unitIds: string[], subUnitIds: string[] = []) => ({ role, unitIds, subUnitIds, enabled: true })
    await put('groups/mls/access/unit', scope('unitLeader', ['troupe']))
    await put('groups/mls/access/other', scope('unitLeader', ['clan']))
    await put('groups/mls/access/cp', scope('subUnitLeader', ['troupe'], ['aigles']))
    await put('groups/mls/activities/reunion', { unitId: 'troupe', subUnitId: null, typeId: 'reunion' })
    await put('groups/mls/activities/camp', { unitId: 'troupe', subUnitId: null, typeId: 'camp-ete' })
    for (const who of ['unit', 'chefs']) await put(`groups/mls/units/troupe/objectives/2026-1-${who}`, { items: [] })
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore
const at = (db: Firestore, id: string) => doc(db, `groups/mls/units/troupe/objectives/${id}`)

describe('trimestre objectives and réunions', () => {
  it('lets the unit’s chiefs write objectives, and no one else', async () => {
    await assertSucceeds(setDoc(at(as('unit'), '2026-2-chefs'), list('unit')))
    await assertFails(setDoc(at(as('other'), '2026-2-unit'), list('other')))
    await assertFails(setDoc(at(as('cp'), '2026-2-unit'), list('cp')))
    await assertFails(getDoc(at(as('other'), '2026-1-unit')))
  })

  it('hides the chiefs’ objectives from a CP', async () => {
    await assertSucceeds(getDoc(at(as('cp'), '2026-1-unit')))
    await assertSucceeds(getDoc(at(as('cp'), '2026-3-haute')))
    await assertFails(getDoc(at(as('cp'), '2026-1-chefs')))
  })

  it('keeps a réunion’s plan and games from a CP', async () => {
    const part = (db: Firestore, id: string) => doc(db, `groups/mls/activities/reunion/file/${id}`)
    const stamp = { updatedBy: 'unit', updatedAt: serverTimestamp() }
    await assertSucceeds(setDoc(part(as('unit'), 'plan'), { reminders: '', programme: [], ...stamp }))
    await assertSucceeds(setDoc(part(as('unit'), 'games'), { story: '', games: [], materials: [], ...stamp }))
    await assertFails(setDoc(part(as('unit'), 'other'), { ...stamp }))
    await assertFails(getDoc(part(as('cp'), 'plan')))
    await assertSucceeds(getDoc(part(as('unit'), 'plan')))
    await assertFails(getDoc(part(as('cp'), 'games')))
    await assertFails(setDoc(part(as('cp'), 'plan'), { reminders: '', programme: [], updatedBy: 'cp', updatedAt: serverTimestamp() }))
    await assertFails(getDoc(part(as('other'), 'plan')))
  })

  it('keeps the Unité’s réunions and camps from a CP', async () => {
    const db = as('cp')
    const meetings = query(collection(db, 'groups/mls/activities'), where('unitId', '==', 'troupe'), where('typeId', '==', 'reunion'), where('subUnitId', '==', null))
    await assertFails(getDocs(meetings))
    await assertFails(getDoc(doc(db, 'groups/mls/activities/reunion')))
    await assertFails(getDocs(collection(db, 'groups/mls/activities/reunion/programme')))
    await assertFails(setDoc(doc(db, 'groups/mls/activities/reunion/programme/x'), { title: 'x' }))
    await assertFails(getDoc(doc(db, 'groups/mls/activities/camp')))
  })
})

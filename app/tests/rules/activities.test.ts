import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, where, setDoc, updateDoc, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const line = { key: 'a', itemId: null, what: 'Bois', quantity: 1 }
const activity = (over: object = {}) => ({
  title: 'Camp', unitId: 'troupe', place: '', fromDate: new Date(), toDate: new Date(), lines: [line], state: 'preparation',
  createdBy: 'unit', capacity: null, count: 0, lastMember: null, updatedAt: serverTimestamp(),
  typeId: 'camp-ete', subUnitId: null, sections: ['materials', 'documents'], ready: [], driveUrl: '', leads: '', archived: false, sourceId: null,
  ...over,
})
const link = (uid: string, over: object = {}) => ({
  title: 'Jeux', url: 'https://drive.google.com/drive/folders/abc', category: 'games', section: null, note: '',
  updatedBy: uid, updatedAt: serverTimestamp(), ...over,
})

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    const scope = (role: string, unitIds: string[], subUnitIds: string[] = []) => ({ role, unitIds, subUnitIds, enabled: true })
    await put('groups/mls/access/chief', scope('groupLeader', []))
    await put('groups/mls/access/unit', scope('unitLeader', ['troupe']))
    await put('groups/mls/access/other', scope('unitLeader', ['clan']))
    await put('groups/mls/access/cp', scope('subUnitLeader', ['troupe'], ['aigles']))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id, type: id === 'troupe' ? 'Troupe' : 'Clan' })
    await put('groups/mls/subUnits/aigles', { unitId: 'troupe' })
    for (const uid of ['chief', 'unit', 'other', 'cp']) await put(`users/${uid}`, { displayName: uid })
    await put('groups/mls/activities/whole', activity({ unitId: null }))
    await put('groups/mls/activities/camp', activity())
    await put('groups/mls/activities/patrol', activity({ typeId: 'camp-patrouille', subUnitId: 'aigles', capacity: 5, count: 2 }))
    await put('groups/mls/activities/old', { ...activity({ state: 'planned' }), typeId: 'sortie' })
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore
const at = (db: Firestore, id: string) => doc(db, `groups/mls/activities/${id}`)
const paper = (db: Firestore, id: string, d = 'x') => doc(db, `groups/mls/activities/${id}/documents/${d}`)
const stamp = { updatedAt: serverTimestamp() }

describe('activities', () => {
  it('accepts a sous-unité only inside its own unit', async () => {
    await assertSucceeds(setDoc(at(as('unit'), 'n'), activity({ subUnitId: 'aigles' })))
    await assertFails(setDoc(at(as('chief'), 'm'), activity({ unitId: 'clan', subUnitId: 'aigles', createdBy: 'chief' })))
    await assertFails(setDoc(at(as('chief'), 'g'), activity({ unitId: null, subUnitId: 'aigles', createdBy: 'chief' })))
  })

  it('checks status, sections, links and places', async () => {
    const change = (data: object) => updateDoc(at(as('unit'), 'patrol'), { ...data, ...stamp })
    await assertSucceeds(change({ state: 'scheduled', leads: 'Ursula', driveUrl: 'https://docs.google.com/document/d/1' }))
    await assertFails(change({ state: 'ongoing' }))
    await assertFails(change({ sections: ['secret'] }))
    await assertFails(change({ driveUrl: 'https://drive.google.com.evil.example/x' }))
    await assertFails(change({ driveUrl: 'javascript:alert(1)' }))
    await assertFails(change({ capacity: 1 }))
    await assertSucceeds(change({ capacity: 2 }))
  })

  it('still lets an activity from before the redesign be edited', async () => {
    await assertSucceeds(updateDoc(at(as('unit'), 'old'), { title: 'Sortie', ...stamp }))
  })

  it('lets a CP change their own patrouille’s camp and no other activity', async () => {
    const change = (id: string, data: object) => updateDoc(at(as('cp'), id), { ...data, ...stamp })
    await assertSucceeds(change('patrol', { lines: arrayUnion({ ...line, key: 'b' }) }))
    await assertSucceeds(change('patrol', { ready: arrayUnion('materials') }))
    await assertSucceeds(change('patrol', { lines: arrayRemove(line) }))
    await assertSucceeds(change('patrol', { title: 'Autre' }))
    await assertFails(change('patrol', { unitId: 'clan' }))
    await assertFails(change('patrol', { subUnitId: 'lions' }))
    await assertFails(change('patrol', { typeId: 'camp-ete' }))
    await assertFails(change('camp', { ready: arrayUnion('materials') }))
  })
})

describe('patrouille camps and days', () => {
  const day = (over: object = {}) => activity({ typeId: 'journee-patrouille', subUnitId: 'aigles', createdBy: 'cp', sections: [], ...over })

  it('are the only activities a CP creates and sees', async () => {
    await assertSucceeds(setDoc(at(as('cp'), 'mine'), day()))
    await assertFails(setDoc(at(as('cp'), 'a'), day({ typeId: 'sortie' })))
    await assertFails(setDoc(at(as('cp'), 'b'), day({ subUnitId: null })))
    await assertSucceeds(getDocs(query(collection(as('cp'), 'groups/mls/activities'), where('subUnitId', 'in', ['aigles']), where('typeId', 'in', ['camp-patrouille', 'journee-patrouille']))))
    await assertFails(getDoc(at(as('cp'), 'camp')))
    await assertFails(getDoc(at(as('cp'), 'whole')))
  })

  it('are made by the CP, then changed and remarked on by the unit’s chiefs', async () => {
    await assertFails(setDoc(at(as('unit'), 'theirs'), day({ createdBy: 'unit' })))
    await assertFails(setDoc(at(as('cp'), 'noted'), day({ remarks: 'Bien' })))
    await assertSucceeds(setDoc(at(as('cp'), 'mine'), day()))
    await assertSucceeds(updateDoc(at(as('unit'), 'mine'), { title: 'Revu', remarks: 'Prévoir la trousse', ...stamp }))
    await assertSucceeds(updateDoc(at(as('cp'), 'mine'), { title: 'Fait', ...stamp }))
    await assertFails(updateDoc(at(as('cp'), 'mine'), { remarks: '', ...stamp }))
    await assertFails(updateDoc(at(as('unit'), 'mine'), { typeId: 'sortie', ...stamp }))
    await assertFails(updateDoc(at(as('unit'), 'camp'), { typeId: 'camp-patrouille', subUnitId: 'aigles', ...stamp }))
  })

  it('leave a unit’s activities out of the Chef de Groupe’s hands', async () => {
    await assertSucceeds(getDoc(at(as('chief'), 'camp')))
    await assertFails(updateDoc(at(as('chief'), 'camp'), { title: 'x', ...stamp }))
    await assertSucceeds(updateDoc(at(as('chief'), 'whole'), { title: 'x', ...stamp }))
  })
})

describe('activity documents', () => {
  it('are kept by those who prepare the activity', async () => {
    await assertSucceeds(setDoc(paper(as('unit'), 'camp'), link('unit')))
    await assertSucceeds(setDoc(paper(as('cp'), 'patrol'), link('cp')))
    await assertFails(setDoc(paper(as('cp'), 'camp', 'y'), link('cp')))
    await assertFails(setDoc(paper(as('other'), 'camp', 'y'), link('other')))
    await assertFails(setDoc(paper(as('unit'), 'whole'), link('unit')))
    await assertSucceeds(setDoc(paper(as('chief'), 'whole'), link('chief')))
    await assertFails(deleteDoc(paper(as('other'), 'camp')))
    await assertSucceeds(deleteDoc(paper(as('unit'), 'camp')))
  })

  it('are read by those who see the activity', async () => {
    await assertSucceeds(setDoc(paper(as('chief'), 'whole'), link('chief')))
    await assertSucceeds(setDoc(paper(as('unit'), 'camp'), link('unit')))
    await assertSucceeds(getDoc(paper(as('other'), 'whole')))
    await assertFails(getDoc(paper(as('cp'), 'camp')))
    await assertFails(getDoc(paper(as('other'), 'camp')))
  })

  it('only point to Google Drive', async () => {
    for (const url of ['https://example.com/a', 'http://drive.google.com/a', 'https://drive.google.com.evil.example/a']) {
      await assertFails(setDoc(paper(as('unit'), 'camp'), link('unit', { url })))
    }
  })
})

const stampBy = (uid: string) => ({ updatedBy: uid, updatedAt: serverTimestamp() })
const sub = (db: Firestore, activityId: string, kind: string, id = 'x') => doc(db, `groups/mls/activities/${activityId}/${kind}/${id}`)
const step = (uid: string, over: object = {}) => ({
  day: 0, start: '09:00', end: '10:00', typeId: '', title: 'Jeu', description: '', leads: '', place: '', equipment: [], documentIds: [], notes: '',
  ...stampBy(uid), ...over,
})
const spend = (uid: string, over: object = {}) => ({
  kind: 'expense', categoryId: '', description: 'Bus', currency: 'USD', estimated: 5000, actual: null, responsible: '', docUrl: '', ...stampBy(uid), ...over,
})
const meal = (uid: string) => ({ day: 0, mealType: 'lunch', dish: 'Riz', people: null, ingredients: [], ...stampBy(uid) })
const task = (uid: string, over: object = {}) => ({
  title: 'Réserver le bus', assigneeUid: 'other', assigneeName: 'Carla', deadline: null, done: false, section: null, ...stampBy(uid), ...over,
})
const review = (uid: string) => ({ feedback: 'Bien', worked: '', problems: '', recommendations: '', ...stampBy(uid) })

describe('programme', () => {
  it('is written by those who prepare, with real times', async () => {
    await assertSucceeds(setDoc(sub(as('unit'), 'camp', 'programme'), step('unit')))
    await assertSucceeds(setDoc(sub(as('cp'), 'patrol', 'programme'), step('cp')))
    await assertFails(setDoc(sub(as('cp'), 'camp', 'programme', 'y'), step('cp')))
    await assertFails(setDoc(sub(as('other'), 'camp', 'programme', 'y'), step('other')))
    for (const bad of [{ end: '09:00' }, { start: '25:00' }, { day: -1 }, { title: '' }, { secret: 1 }]) {
      await assertFails(setDoc(sub(as('unit'), 'camp', 'programme'), step('unit', bad)))
    }
    await assertFails(getDoc(sub(as('cp'), 'camp', 'programme')))
    await assertFails(getDoc(sub(as('other'), 'camp', 'programme')))
    await assertSucceeds(deleteDoc(sub(as('unit'), 'camp', 'programme')))
  })
})

describe('money', () => {
  it('is closed to a CP, other units, and unit leaders on group activities', async () => {
    await assertSucceeds(setDoc(sub(as('unit'), 'camp', 'budget'), spend('unit')))
    await assertSucceeds(setDoc(sub(as('unit'), 'camp', 'meals'), meal('unit')))
    for (const uid of ['cp', 'other']) {
      await assertFails(getDoc(sub(as(uid), 'camp', 'budget')))
      await assertFails(getDoc(sub(as(uid), 'camp', 'meals')))
      await assertFails(setDoc(sub(as(uid), 'camp', 'budget', 'y'), spend(uid)))
    }
    await assertFails(setDoc(sub(as('cp'), 'patrol', 'budget'), spend('cp')))
    await assertFails(setDoc(sub(as('unit'), 'whole', 'budget'), spend('unit')))
    await assertSucceeds(setDoc(sub(as('chief'), 'whole', 'budget'), spend('chief')))
    for (const bad of [{ currency: 'EUR' }, { estimated: -1 }, { estimated: 1.5 }, { docUrl: 'https://example.com' }]) {
      await assertFails(setDoc(sub(as('unit'), 'camp', 'budget'), spend('unit', bad)))
    }
  })
})

describe('tasks', () => {
  it('can only be ticked by the person given one, who finds it across activities', async () => {
    await assertSucceeds(setDoc(sub(as('unit'), 'camp', 'tasks'), task('unit')))
    await assertSucceeds(updateDoc(sub(as('other'), 'camp', 'tasks'), { done: true, ...stampBy('other') }))
    await assertFails(updateDoc(sub(as('other'), 'camp', 'tasks'), { title: 'x', ...stampBy('other') }))
    await assertFails(setDoc(sub(as('other'), 'camp', 'tasks', 'y'), task('other')))
    await assertSucceeds(getDocs(query(collectionGroup(as('other'), 'tasks'), where('assigneeUid', '==', 'other'))))
    await assertFails(getDocs(query(collectionGroup(as('unit'), 'tasks'), where('assigneeUid', '==', 'other'))))
  })
})

describe('bilan, types, templates and directory', () => {
  it('keeps the Bilan to leaders', async () => {
    await assertSucceeds(setDoc(sub(as('unit'), 'camp', 'review', 'bilan'), review('unit')))
    await assertFails(setDoc(sub(as('unit'), 'camp', 'review', 'other'), review('unit')))
    await assertFails(getDoc(sub(as('cp'), 'camp', 'review', 'bilan')))
    await assertFails(deleteDoc(sub(as('unit'), 'camp', 'review', 'bilan')))
  })

  it('keeps types to the owner, and templates to the owner and the Chef de Groupe', async () => {
    const type = { label: { fr: 'a', en: 'a' }, category: 'camps', sections: [], cover: '', order: 1, active: true }
    await assertFails(setDoc(doc(as('chief'), 'groups/mls/activityTypes/x'), type))
    await assertFails(setDoc(doc(as('unit'), 'groups/mls/activityTemplates/x'), { name: 'a', typeId: 'reunion', content: {}, ...stampBy('unit') }))
    await assertSucceeds(getDoc(doc(as('cp'), 'groups/mls/activityTypes/x')))
    await assertSucceeds(getDoc(doc(as('unit'), 'groups/mls/activityTemplates/x')))
    await assertFails(getDoc(doc(as('cp'), 'groups/mls/activityTemplates/x')))
  })

  it('lets each leader publish only their own true name', async () => {
    const me = (name: string, unitIds: string[]) => ({ name, unitIds, updatedAt: serverTimestamp() })
    await assertSucceeds(setDoc(doc(as('unit'), 'groups/mls/directory/unit'), me('unit', ['troupe'])))
    await assertFails(setDoc(doc(as('unit'), 'groups/mls/directory/unit'), me('Chef', ['troupe'])))
    await assertFails(setDoc(doc(as('unit'), 'groups/mls/directory/unit'), me('unit', ['clan'])))
    await assertFails(setDoc(doc(as('unit'), 'groups/mls/directory/cp'), me('cp', ['troupe'])))
  })
})

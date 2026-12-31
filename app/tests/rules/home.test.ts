import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const day = Timestamp.fromDate(new Date('2027-01-10T12:00:00Z'))
const past = Timestamp.fromDate(new Date('2026-01-01T00:00:00Z'))
const future = Timestamp.fromDate(new Date('2030-01-01T00:00:00Z'))

const announcement = (over: object = {}) => ({
  title: 'Info', message: 'Texte', priority: 'normal', category: '', pinned: false, needsAck: true, picture: '', link: '',
  publishAt: past, expiresOn: null, everyone: false, unitIds: ['troupe'], roles: [], authorUid: 'chief', authorName: 'chief', authorRole: 'groupLeader', updatedBy: 'chief', updatedAt: serverTimestamp(), ...over,
})
const event = (uid: string, over: object = {}) => ({
  title: 'Conseil', type: 'councils', fromDate: day, toDate: day, startTime: '18:00', endTime: '20:00', description: '', place: '', lead: '',
  unitId: 'troupe', subUnitId: null, everyone: false, unitIds: ['troupe'], roles: [], repeat: 'none', until: null, reminderDays: null,
  driveUrl: '', activityId: null, createdBy: uid, updatedBy: uid, updatedAt: serverTimestamp(), ...over,
})
const forCp = (uid: string, over: object = {}) => event(uid, { subUnitId: 'aigles', unitIds: [], ...over })

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    const put = (path: string, data: object) => setDoc(doc(db, path), data)
    const scope = (role: string, unitIds: string[], subUnitIds: string[] = []) => ({ role, unitIds, subUnitIds, enabled: true })
    for (const uid of ['chief', 'unit']) await put(`users/${uid}`, { displayName: uid })
    await put('groups/mls/access/chief', scope('groupLeader', []))
    await put('groups/mls/access/unit', scope('unitLeader', ['troupe']))
    await put('groups/mls/access/other', scope('unitLeader', ['clan']))
    await put('groups/mls/access/cp', scope('subUnitLeader', ['troupe'], ['aigles']))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id })
    await put('groups/mls/subUnits/aigles', { unitId: 'troupe' })
    await put('groups/mls/announcements/troupe', announcement())
    await put('groups/mls/announcements/cps', announcement({ forCps: true }))
    await put('groups/mls/announcements/later', announcement({ publishAt: future }))
    await put('groups/mls/announcements/leaders', announcement({ unitIds: [], roles: ['unitLeader'] }))
    await put('groups/mls/calendarEvents/troupe', event('chief', { unitId: null }))
    await put('groups/mls/calendarEvents/patrol', forCp('unit'))
    await put('groups/mls/pictures/p', { data: 'data:image/webp;base64,AA==' })
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore
const news = (db: Firestore, id: string) => doc(db, `groups/mls/announcements/${id}`)
const cal = (db: Firestore, id: string) => doc(db, `groups/mls/calendarEvents/${id}`)

describe('announcements', () => {
  it('shows each one only to its audience, once published', async () => {
    await assertSucceeds(getDoc(news(as('unit'), 'troupe')))
    await assertFails(getDoc(news(as('cp'), 'troupe')))
    await assertSucceeds(getDoc(news(as('cp'), 'cps')))
    await assertFails(getDoc(news(as('other'), 'troupe')))
    await assertFails(getDoc(news(as('stranger'), 'troupe')))
    // Its writers see it before the day; its readers do not.
    await assertSucceeds(getDoc(news(as('unit'), 'later')))
    await assertFails(getDoc(news(as('cp'), 'later')))
    await assertSucceeds(getDoc(news(as('chief'), 'later')))
    await assertSucceeds(getDoc(news(as('other'), 'leaders')))
    await assertFails(getDoc(news(as('cp'), 'leaders')))
  })

  it('answers the queries the app makes, and no wider one', async () => {
    const all = collection(as('cp'), 'groups/mls/announcements')
    const published = where('publishAt', '<=', Timestamp.fromMillis(Date.now() - 60_000))
    await assertSucceeds(getDocs(query(all, where('forCps', '==', true), where('unitIds', 'array-contains-any', ['troupe']), published)))
    await assertFails(getDocs(query(all, where('unitIds', 'array-contains-any', ['troupe']), published)))
    await assertFails(getDocs(query(all, where('everyone', '==', true), published)))
    await assertFails(getDocs(all))
    await assertFails(getDocs(query(all, where('unitIds', 'array-contains-any', ['clan']), published)))
  })

  it('is written by the chiefs, never to CPs by the Chef de Groupe, and acknowledged by its readers only', async () => {
    await assertSucceeds(setDoc(news(as('chief'), 'n'), announcement()))
    const mine = { updatedBy: 'unit', authorUid: 'unit', authorName: 'unit', authorRole: 'unitLeader', forCps: true }
    await assertSucceeds(setDoc(news(as('unit'), 'n2'), announcement({ ...mine, target: '/attendance' })))
    // A unit's chiefs write to their CPs only.
    await assertFails(setDoc(news(as('unit'), 'n8'), announcement({ ...mine, forCps: false })))
    await assertFails(setDoc(news(as('unit'), 'n4'), announcement({ ...mine, unitIds: ['clan'] })))
    await assertFails(setDoc(news(as('unit'), 'n5'), announcement({ ...mine, everyone: true, unitIds: [] })))
    // Nobody signs for someone else, and a task link stays inside the site.
    await assertFails(setDoc(news(as('unit'), 'n9'), announcement({ ...mine, authorName: 'chief' })))
    await assertFails(setDoc(news(as('unit'), 'n10'), announcement({ ...mine, authorUid: 'chief' })))
    await assertFails(setDoc(news(as('unit'), 'n11'), announcement({ ...mine, target: '//elsewhere.test' })))
    await assertFails(setDoc(news(as('unit'), 'n2'), announcement({ ...mine, authorName: 'other' })))
    await assertFails(setDoc(news(as('chief'), 'n6'), announcement({ forCps: true })))
    await assertFails(setDoc(news(as('chief'), 'n7'), announcement({ unitIds: [], roles: ['subUnitLeader'] })))
    await assertFails(setDoc(news(as('chief'), 'n3'), announcement({ link: 'javascript:alert(1)' })))
    const ack = (uid: string, who = uid) => setDoc(doc(as(uid), `groups/mls/announcements/troupe/acks/${who}`), { at: serverTimestamp() })
    await assertSucceeds(ack('unit'))
    await assertFails(ack('other'))
    await assertFails(ack('unit', 'cp'))
  })
})

describe('calendar events', () => {
  it('lets a unit leader plan for their unit only', async () => {
    await assertSucceeds(setDoc(cal(as('unit'), 'n'), event('unit')))
    await assertFails(setDoc(cal(as('unit'), 'a'), event('unit', { unitId: 'clan', unitIds: ['clan'] })))
    await assertFails(setDoc(cal(as('unit'), 'b'), event('unit', { everyone: true })))
    await assertFails(setDoc(cal(as('unit'), 'c'), event('unit', { unitIds: ['troupe', 'clan'] })))
    await assertFails(setDoc(cal(as('other'), 'troupe'), event('chief')))
    await assertFails(deleteDoc(cal(as('other'), 'patrol')))
  })

  it('accepts an all-day event for the whole group', async () => {
    const whole = { unitId: null, everyone: true, unitIds: [], startTime: '', endTime: '', type: 'other' }
    await assertSucceeds(setDoc(cal(as('chief'), 'g'), event('chief', whole)))
  })

  it('refuses invalid dates and hours', async () => {
    const before = Timestamp.fromDate(new Date('2027-01-09T12:00:00Z'))
    await assertFails(setDoc(cal(as('unit'), 'a'), event('unit', { toDate: before })))
    await assertFails(setDoc(cal(as('unit'), 'b'), event('unit', { endTime: '17:00' })))
    await assertFails(setDoc(cal(as('unit'), 'c'), event('unit', { endTime: '' })))
    await assertSucceeds(setDoc(cal(as('unit'), 'd'), event('unit', { startTime: '', endTime: '' })))
  })

  it('lets a CP plan only once the owner allows it', async () => {
    await assertFails(setDoc(cal(as('cp'), 'n'), forCp('cp')))
    await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'platformConfig/runtime'), { configuration: { home: { subUnitEvents: true } } }))
    await assertSucceeds(setDoc(cal(as('cp'), 'n'), forCp('cp')))
    await assertFails(setDoc(cal(as('cp'), 'm'), event('cp')))
  })

  it('shows events to those concerned', async () => {
    await assertSucceeds(getDoc(cal(as('cp'), 'patrol')))
    await assertSucceeds(getDoc(cal(as('unit'), 'patrol')))
    await assertFails(getDoc(cal(as('other'), 'patrol')))
    await assertFails(getDoc(cal(as('other'), 'troupe')))
    const all = (uid: string) => collection(as(uid), 'groups/mls/calendarEvents')
    await assertSucceeds(getDocs(query(all('cp'), where('subUnitId', 'in', ['aigles']))))
    await assertSucceeds(getDocs(query(all('unit'), where('unitId', 'in', ['troupe']))))
    await assertFails(getDocs(all('unit')))
  })
})

describe('leaders’ photographs', () => {
  it('need an approved account', async () => {
    await assertSucceeds(getDoc(doc(as('cp'), 'groups/mls/pictures/p')))
    await assertFails(getDoc(doc(as('stranger'), 'groups/mls/pictures/p')))
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'groups/mls/pictures/p')))
  })

  it('are added by those who write announcements, with consent confirmed', async () => {
    const picture = (uid: string, over: object = {}) => ({
      data: 'data:image/webp;base64,AA==', sizeBytes: 10, width: 10, height: 10, consent: true, createdBy: uid, createdAt: serverTimestamp(), ...over,
    })
    await assertSucceeds(setDoc(doc(as('chief'), 'groups/mls/pictures/a'), picture('chief')))
    await assertFails(setDoc(doc(as('chief'), 'groups/mls/pictures/b'), picture('chief', { consent: false })))
    await assertSucceeds(setDoc(doc(as('unit'), 'groups/mls/pictures/c'), picture('unit')))
    await assertFails(setDoc(doc(as('cp'), 'groups/mls/pictures/d'), picture('cp')))
  })
})

describe('profile pictures', () => {
  const avatar = (over: object = {}) => ({ data: 'data:image/webp;base64,AA==', updatedAt: serverTimestamp(), ...over })
  const at = (who: string, owner: string) => doc(as(who), `groups/mls/avatars/${owner}`)

  it('are written only by their own account, as a small picture', async () => {
    await assertSucceeds(setDoc(at('cp', 'cp'), avatar()))
    await assertSucceeds(setDoc(at('cp', 'cp'), avatar()))
    await assertFails(setDoc(at('unit', 'cp'), avatar()))
    await assertFails(setDoc(at('chief', 'cp'), avatar()))
    await assertFails(setDoc(at('stranger', 'stranger'), avatar()))
    await assertFails(setDoc(at('cp', 'cp'), avatar({ data: 'data:image/svg+xml;base64,AA==' })))
    await assertFails(setDoc(at('cp', 'cp'), avatar({ data: `data:image/webp;base64,${'A'.repeat(60001)}` })))
    await assertFails(setDoc(at('cp', 'cp'), avatar({ extra: true })))
  })

  it('are read by their account and removed by it or a manager', async () => {
    await assertSucceeds(setDoc(at('cp', 'cp'), avatar()))
    await assertSucceeds(getDoc(at('cp', 'cp')))
    await assertSucceeds(getDoc(at('chief', 'cp')))
    // Another leader sees it, as beside an announcement; someone without access does not.
    await assertSucceeds(getDoc(at('other', 'cp')))
    await assertFails(getDoc(at('stranger', 'cp')))
    await assertFails(deleteDoc(at('other', 'cp')))
    await assertSucceeds(deleteDoc(at('cp', 'cp')))
  })
})

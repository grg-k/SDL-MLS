import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LedgerError, recordPayment, saveFees, setRegistration } from '../../src/data/registrations'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env.cleanup())

const activity = (unitId: string | null, capacity: number | null) => ({
  title: 'Camp', unitId, place: '', fromDate: new Date(), toDate: new Date(), lines: [], state: 'planned',
  createdBy: 'seed', updatedAt: new Date(), capacity, count: 0, lastMember: null,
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
    await put('groups/mls/access/sub', scope('subUnitLeader', ['troupe'], ['aigles']))
    for (const id of ['troupe', 'clan']) await put(`groups/mls/units/${id}`, { name: id, type: 'Troupe', sex: 'M', order: 1, active: true })
    for (const [id, unitId] of [['a', 'troupe'], ['b', 'troupe'], ['c', 'clan']]) await put(`groups/mls/members/${id}`, { unitId, active: true })
    await put('groups/mls/activities/camp', activity('troupe', 1))
    await put('groups/mls/activities/all', activity(null, null))
  })
})

const as = (uid: string) => env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true }).firestore() as unknown as Firestore
const member = (memberId: string, unitId = 'troupe') => ({ memberId, name: memberId, unitId })
const read = async (path: string) => {
  let data: Record<string, unknown> | undefined
  await env.withSecurityRulesDisabled(async (c) => {
    data = (await getDoc(doc(c.firestore(), `groups/mls/activities/${path}`))).data()
  })
  return data
}
const join = (id: string, event = 'camp', uid = 'unit', unit = 'troupe') => setRegistration(as(uid), uid, event, member(id, unit), true)

describe('registration', () => {
  it('counts places, waits when full and frees them', async () => {
    expect(await join('a')).toBe('registered')
    expect(await join('a')).toBe('registered')
    expect(await join('b')).toBe('waitlisted')
    expect(await read('camp')).toMatchObject({ count: 1 })
    await setRegistration(as('unit'), 'unit', 'camp', member('a'), false)
    expect(await join('b')).toBe('registered')
    expect(await read('camp')).toMatchObject({ count: 1 })
  })

  it('never overfills, even when two register at once', async () => {
    const results = await Promise.all([join('a'), join('b')])
    expect(results.sort()).toEqual(['registered', 'waitlisted'])
    expect(await read('camp')).toMatchObject({ count: 1 })
  })

  it('takes each unit’s own members only, and groups activities take all', async () => {
    await assertFails(join('c', 'camp', 'other', 'clan'))
    await assertFails(join('a', 'camp', 'other'))
    await assertFails(join('a', 'camp', 'sub'))
    await join('c', 'all', 'other', 'clan')
    await join('a', 'all')
    expect(await read('all')).toMatchObject({ count: 2 })
  })

  it('refuses a forged counter or a registration without one', async () => {
    const ref = doc(as('unit'), 'groups/mls/activities/camp')
    await assertFails(updateDoc(ref, { count: 1, lastMember: 'a', updatedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(as('unit'), 'groups/mls/activities/camp/registrations/a'), {
      memberId: 'a', name: 'a', unitId: 'troupe', status: 'registered', updatedBy: 'unit', updatedAt: serverTimestamp(),
    }))
  })

  it('shows a unit only its own registrations, and group activities to every leader', async () => {
    await join('c', 'all', 'other', 'clan')
    await assertFails(getDoc(doc(as('unit'), 'groups/mls/activities/all/registrations/c')))
    const list = (uid: string) => getDocs(query(collection(as(uid), 'groups/mls/activities/all/registrations'), where('unitId', '==', 'clan')))
    await assertSucceeds(list('other'))
    await assertSucceeds(list('chief'))
    await assertFails(list('unit'))
    await assertFails(getDocs(query(collection(as('sub'), 'groups/mls/activities'), where('unitId', '==', null))))
    await assertFails(getDoc(doc(as('other'), 'groups/mls/activities/camp')))
  })
})

describe('consent and fees', () => {
  const usd = (amountMinor: number, kind: 'payment' | 'refund' = 'payment') => ({ currency: 'USD' as const, amountMinor, kind })
  const pay = (entry: ReturnType<typeof usd>, id?: string) => recordPayment(as('unit'), 'unit', 'camp', 'a', 'troupe', entry, id)

  beforeEach(() => join('a'))

  it('keeps two ledgers, records an entry once and never refunds more than received', async () => {
    await saveFees(as('unit'), 'unit', 'camp', 'a', 'troupe', { consent: 'received', dueUsdCents: 2500, dueLbp: 100000 })
    await pay(usd(1000), 'p1')
    await pay(usd(1000), 'p1')
    await recordPayment(as('unit'), 'unit', 'camp', 'a', 'troupe', { currency: 'LBP', amountMinor: 50000, kind: 'payment' })
    await pay(usd(400, 'refund'))
    expect(await read('camp/private/a')).toMatchObject({ paidUsdCents: 600, paidLbp: 50000, dueUsdCents: 2500, consent: 'received' })
    await expect(pay(usd(9999, 'refund'))).rejects.toBeInstanceOf(LedgerError)
  })

  it('works when the first thing recorded is a payment', async () => {
    await pay(usd(500), 'first')
    expect(await read('camp/private/a')).toMatchObject({ paidUsdCents: 500 })
    expect(await read('camp/private/a/payments/first')).toMatchObject({ amountMinor: 500 })
  })

  it('is closed to CP, other units and hand-edited totals', async () => {
    await saveFees(as('unit'), 'unit', 'camp', 'a', 'troupe', { dueUsdCents: 100 })
    for (const uid of ['sub', 'other']) await assertFails(getDoc(doc(as(uid), 'groups/mls/activities/camp/private/a')))
    await assertSucceeds(getDoc(doc(as('chief'), 'groups/mls/activities/camp/private/a')))
    await assertFails(updateDoc(doc(as('unit'), 'groups/mls/activities/camp/private/a'), { paidUsdCents: 100, updatedAt: serverTimestamp() }))
  })
})

import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { arrayUnion, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  acceptOffer, answerNeed, approveRequest, bookLoan, cancelLoan, checkOut, closeNeed, collectLoan, correctStock, createItem, createNeed, logStock, releaseHold, reportLost, returnLoan, updateDetails,
  StockError, type NewNeed,
} from '../../src/data/inventoryOps'
import { dayNumber, MAX_LOAN_DAYS } from '../../src/inventory/calendar'
import type { ItemDetails } from '../../src/inventory/model'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
afterAll(() => env?.cleanup())

const details: ItemDetails = {
  name: 'Lampe', categoryId: 'c', unitIds: [], kind: 'reusable', measure: 'piece', condition: 'good', code: '', responsible: '', lendable: false, needsApproval: false, minStock: 2, location: 'Local', expiryDate: null, active: true,
}
// Stored quantities are thousandths.
const stored = (unitIds: string[], over: object = {}) => ({
  ...details, unitIds, total: 8000, available: 8000, damaged: 0, minStock: 2000, lastMoveId: 'seed',
  updatedBy: 'seed', updatedAt: new Date(), ...over,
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
    for (const uid of ['chief', 'unit', 'other', 'sub', 'off']) await put(`users/${uid}`, { displayName: uid })
    for (const id of ['troupe', 'clan', 'meute']) await put(`groups/mls/units/${id}`, { name: id, type: id, sex: 'M', order: 1, active: true })
    await put('groups/mls/inventory/shared', stored([]))
    await put('groups/mls/inventory/tents', stored(['troupe']))
    await put('groups/mls/inventory/stoves', stored(['clan']))
    await put('groups/mls/inventory/pots', stored(['troupe', 'clan']))
    await put('groups/mls/inventory/rice', stored([], { measure: 'kg', kind: 'consumable' }))
  })
})

const as = (uid: string) =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'password' } })
    .firestore() as unknown as Firestore

const read = async (path: string) => {
  let data: Record<string, any> = {}
  await env.withSecurityRulesDisabled(async (context) => {
    data = (await getDoc(doc(context.firestore(), path.startsWith('loans/') || path.startsWith('needs/') ? `groups/mls/${path}` : `groups/mls/inventory/${path}`))).data()!
  })
  return data
}
/** The part of a history entry that repeats what the item says afterwards. */
const facts = (uid: string, itemId: string, ownerUnitIds: string[], total: number, available: number) => ({
  itemId, itemName: 'Lampe', ownerUnitIds, totalAfter: total, availableAfter: available, damagedAfter: 0, actorName: uid, changes: null,
})
const items = (db: Firestore) => collection(db, 'groups/mls/inventory')
const item = (db: Firestore, id: string) => doc(db, `groups/mls/inventory/${id}`)


beforeEach(async () => {
  // Stoves may be asked for by others; the group's generator only with approval.
  await env.withSecurityRulesDisabled(async (c) => {
    await updateDoc(doc(c.firestore(), 'groups/mls/inventory/stoves'), { lendable: true })
    await setDoc(doc(c.firestore(), 'groups/mls/inventory/generator'), stored([], { needsApproval: true }))
  })
})

/** A day `n` days from today. */
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const on = (n: number) => String(dayNumber(day(n)))
const held = async (itemId: string) => (await read(`${itemId}/calendar/days`))?.days as Record<string, number>
const count = async (path: string) => {
  let n = 0
  await env.withSecurityRulesDisabled(async (c) => {
    n = (await getDocs(collection(c.firestore(), path))).size
  })
  return n
}
const ask = (over: Partial<NewNeed> = {}, id?: string) =>
  createNeed(
    as('unit'),
    'unit',
    { itemId: 'stoves', what: 'Lampe', quantity: 5, measure: 'piece', fromDate: day(5), toDate: day(7), borrowerUnitId: 'troupe', toUnitIds: ['clan'], note: '', ...over },
    id,
  )
const approve = (needId: string, quantity: number) => approveRequest(as('other'), 'other', needId, quantity)
const take = (days: number, quantity: number, over: { uid?: string; item?: string; unit?: string; op?: string } = {}) => {
  const { uid = 'unit', item = 'tents', unit = 'troupe', op } = over
  return checkOut(as(uid), uid, item, unit, quantity, day(days), op)
}

describe('asking for a listed item', () => {
  it('lets other units see and ask only for what is lendable', async () => {
    await assertSucceeds(getDocs(query(items(as('unit')), where('lendable', '==', true))))
    await assertSucceeds(ask())
    await assertFails(ask({ itemId: 'tents', toUnitIds: ['troupe'] }))
    await assertFails(ask({ what: 'Autre chose' }))
    await assertFails(ask({ toUnitIds: [] }))
    await assertSucceeds(ask({ itemId: 'generator', toUnitIds: [] }))
  })

  it('is reserved by its owners, in full or in part, without touching today\u2019s stock', async () => {
    const id = await ask()
    await assertFails(approveRequest(as('unit'), 'unit', id, 5))
    await approve(id, 3)
    expect(await read(`loans/${id}`)).toMatchObject({ state: 'reserved', quantityOut: 3000, booked: 3000 })
    expect(await read('stoves')).toMatchObject({ available: 8000 })
    expect(await held('stoves')).toMatchObject({ [on(5)]: 3000, [on(7)]: 3000 })
    expect(await read(`needs/${id}`)).toMatchObject({ state: 'closed' })
    // Nobody else may close a request just like that.
    await assertFails(closeNeed(as('other'), await ask()))
    await approve(id, 5)
    expect(await held('stoves')).toMatchObject({ [on(5)]: 3000 })
  })

  it('keeps a reserved item from being archived', async () => {
    await approve(await ask(), 2)
    await expect(updateDetails(as('other'), 'other', 'stoves', { ...details, unitIds: ['clan'], active: false })).rejects.toBeInstanceOf(StockError)
  })

  it('can be refused', async () => {
    const id = await ask()
    await approve(id, 0)
    expect(await read(`loans/${id}`)).toMatchObject({ state: 'declined', booked: 0 })
  })

  it('never promises more than there is for the same days, but other days stay free', async () => {
    await approve(await ask({ quantity: 6 }), 6)
    const overlapping = await ask({ quantity: 3, fromDate: day(7), toDate: day(9) })
    await expect(approve(overlapping, 3)).rejects.toBeInstanceOf(StockError)
    await assertSucceeds(approve(overlapping, 2))
    await assertSucceeds(approve(await ask({ quantity: 8, fromDate: day(10), toDate: day(12) }), 8))
  })

  it('cannot be over-promised by approving two requests at once', async () => {
    const [a, b] = [await ask({ quantity: 6 }), await ask({ quantity: 6 })]
    const results = await Promise.allSettled([approve(a, 6), approveRequest(as('chief'), 'chief', b, 6)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await held('stoves')).toMatchObject({ [on(5)]: 6000 })
  })

  it('refuses a walk-up take of what is reserved for those days', async () => {
    await approve(await ask({ quantity: 6 }), 6)
    await expect(take(6, 3, { uid: 'other', item: 'stoves', unit: 'clan' })).rejects.toBeInstanceOf(StockError)
    await assertSucceeds(take(6, 2, { uid: 'other', item: 'stoves', unit: 'clan' }))
    await assertSucceeds(take(4, 6, { uid: 'other', item: 'stoves', unit: 'clan' }))
  })

  it('goes out when handed over, comes back in parts, and frees its days', async () => {
    const id = await ask({ fromDate: day(0), toDate: day(3) })
    await approve(id, 5)
    await assertFails(collectLoan(as('unit'), 'unit', id))
    await collectLoan(as('other'), 'other', id)
    expect(await read('stoves')).toMatchObject({ total: 8000, available: 3000 })
    await expect(cancelLoan(as('unit'), id)).rejects.toBeInstanceOf(StockError)
    await assertFails(returnLoan(as('unit'), 'unit', id, 5))
    await returnLoan(as('other'), 'other', id, 1, 1)
    expect(await read(`loans/${id}`)).toMatchObject({ state: 'partial', booked: 3000 })
    expect(await held('stoves')).toMatchObject({ [on(0)]: 3000 })
    await reportLost(as('other'), 'other', id, 3)
    expect(await read(`loans/${id}`)).toMatchObject({ state: 'closed', booked: 0 })
    expect(await held('stoves')).toMatchObject({ [on(0)]: 0, [on(3)]: 0 })
    expect(await read('stoves')).toMatchObject({ total: 5000, available: 4000, damaged: 1000 })
  })

  it('cannot be handed over long before its days', async () => {
    const id = await ask()
    await approve(id, 5)
    await assertFails(collectLoan(as('other'), 'other', id))
  })

  it('frees its days when cancelled, once, by either side only', async () => {
    const id = await ask()
    await approve(id, 5)
    await assertFails(cancelLoan(as('sub'), id))
    await cancelLoan(as('unit'), id)
    await cancelLoan(as('unit'), id)
    expect(await held('stoves')).toMatchObject({ [on(5)]: 0 })
    expect(await read(`loans/${id}`)).toMatchObject({ state: 'cancelled' })
  })

  it('leaves group stock needing approval to the Chef de Groupe', async () => {
    await expect(take(2, 1, { item: 'generator' })).rejects.toThrow()
    const id = await ask({ itemId: 'generator', toUnitIds: [], fromDate: day(0), toDate: day(1) })
    await assertFails(approve(id, 5))
    await approveRequest(as('chief'), 'chief', id, 5)
    await assertFails(collectLoan(as('unit'), 'unit', id))
    await collectLoan(as('chief'), 'chief', id)
    await assertFails(returnLoan(as('unit'), 'unit', id, 5))
    await assertSucceeds(returnLoan(as('chief'), 'chief', id, 5))
  })

  it('books an offer made from a listed item when it is accepted', async () => {
    const need = await ask({ itemId: null, what: 'R\u00e9chauds', toUnitIds: [] })
    const offer = await answerNeed(as('other'), 'other', need, 'clan', 5, 'stoves')
    expect(await held('stoves')).toBeUndefined()
    await assertFails(acceptOffer(as('other'), 'other', offer))
    await acceptOffer(as('unit'), 'unit', offer, need)
    expect(await held('stoves')).toMatchObject({ [on(5)]: 5000 })
  })
})

describe('the longest loan', () => {
  it('fits within the rules\u2019 limit for every operation', async () => {
    const last = MAX_LOAN_DAYS - 1
    await take(last, 2, { op: 'walk' })
    expect(Object.keys(await held('tents'))).toHaveLength(MAX_LOAN_DAYS)
    await assertSucceeds(returnLoan(as('unit'), 'unit', 'walk', 1, 1))
    const id = await ask({ fromDate: day(0), toDate: day(last) })
    await assertSucceeds(approve(id, 5))
    await assertSucceeds(collectLoan(as('other'), 'other', id))
    await assertSucceeds(returnLoan(as('other'), 'other', id, 2))
    const later = await ask({ fromDate: day(100), toDate: day(100 + last) })
    await assertSucceeds(approve(later, 5))
    await assertSucceeds(cancelLoan(as('unit'), later))
    const offered = await ask({ itemId: null, what: 'R', toUnitIds: [], fromDate: day(200), toDate: day(200 + last) })
    await assertSucceeds(acceptOffer(as('unit'), 'unit', await answerNeed(as('other'), 'other', offered, 'clan', 5, 'stoves'), offered))
  })

  it('refuses a longer one', async () => {
    await expect(take(MAX_LOAN_DAYS, 1)).rejects.toBeInstanceOf(StockError)
    await expect(ask({ fromDate: day(1), toDate: day(1 + MAX_LOAN_DAYS) })).rejects.toBeInstanceOf(StockError)
  })
})

describe('cheating the calendar', () => {
  const calendar = (db: Firestore) => doc(db, 'groups/mls/inventory/stoves/calendar/days')
  const loan = (db: Firestore, id: string) => doc(db, `groups/mls/loans/${id}`)

  it('refuses emptying it, or changing days or quantities alone', async () => {
    const id = await ask()
    await approve(id, 5)
    const db = as('other')
    await assertFails(setDoc(calendar(db), { days: {}, lastOp: `${id}:1` }))
    await assertFails(setDoc(calendar(db), { days: {}, lastOp: `${id}:2` }))
    await assertFails(updateDoc(loan(db, id), { booked: 0, rev: 2 }))
    await assertFails(updateDoc(loan(db, id), { state: 'cancelled' }))
    await assertFails(updateDoc(loan(db, id), { state: 'cancelled', booked: 0, rev: 2 }))
  })

  it('refuses a change that does not match the loan\u2019s days', async () => {
    const id = await ask()
    await approve(id, 5)
    const cancel = (days: Record<string, number>) => {
      const db = as('other')
      const batch = writeBatch(db)
      batch.update(loan(db, id), { state: 'cancelled', booked: 0, rev: 2 })
      batch.set(calendar(db), { days, lastOp: `${id}:2` })
      return batch.commit()
    }
    await assertFails(cancel({ [on(5)]: 0, [on(6)]: 0, [on(7)]: 5000 }))
    await assertFails(cancel({ [on(5)]: 0, [on(6)]: 0, [on(7)]: 0, [on(8)]: -5000 }))
    await assertSucceeds(cancel({ [on(5)]: 0, [on(6)]: 0, [on(7)]: 0 }))
  })

  it('refuses a reservation written without its days', async () => {
    const id = await ask()
    await assertFails(
      setDoc(loan(as('other'), id), {
        needId: id, itemId: 'stoves', name: 'Lampe', measure: 'piece', lenderUnitIds: ['clan'], borrowerUnitId: 'troupe',
        quantityOut: 5000, quantityReturned: 0, quantityLost: 0, createdBy: 'other', decidedBy: 'other',
        createdAt: serverTimestamp(), checkoutAt: null, expectedReturnAt: new Date(`${day(7)}T12:00:00Z`), returnedAt: null,
        state: 'reserved', opIds: [], startDay: dayNumber(day(5)), days: 3, booked: 0, rev: 0,
      }),
    )
  })
})

describe('the same entry sent twice', () => {
  it('records stock once, even when both arrive together', async () => {
    const send = () => logStock(as('unit'), 'unit', 'tents', 'missing', 2, '', null, 'op1')
    await Promise.all([send(), send()])
    await send()
    expect(await read('tents')).toMatchObject({ total: 6000 })
    expect(await count('groups/mls/inventory/tents/moves')).toBe(1)
  })

  it('takes out, creates, hands over and returns once', async () => {
    for (let i = 0; i < 2; i++) await take(2, 4, { op: 'take1' })
    expect(await read('tents')).toMatchObject({ available: 4000 })
    expect(await held('tents')).toMatchObject({ [on(0)]: 4000 })
    for (let i = 0; i < 2; i++) await returnLoan(as('unit'), 'unit', 'take1', 1, 0, 'back1')
    expect(await read('loans/take1')).toMatchObject({ quantityReturned: 1000 })
    for (let i = 0; i < 2; i++) await createItem(as('unit'), 'unit', { ...details, unitIds: ['troupe'] }, 1, 'new1')
    expect(await count('groups/mls/inventory/new1/moves')).toBe(1)
    await ask({ fromDate: day(0), toDate: day(1) }, 'need1')
    await ask({ fromDate: day(0), toDate: day(1) }, 'need1')
    for (let i = 0; i < 2; i++) await approve('need1', 3)
    for (let i = 0; i < 2; i++) await collectLoan(as('other'), 'other', 'need1')
    expect(await read('stoves')).toMatchObject({ available: 5000 })
    expect(await held('stoves')).toMatchObject({ [on(0)]: 3000 })
  })

  it('refuses a return written by hand under an id already used', async () => {
    await take(2, 4, { item: 'shared', op: 'take3' })
    await returnLoan(as('unit'), 'unit', 'take3', 1, 0, 'back3')
    const db = as('unit')
    const batch = writeBatch(db)
    batch.update(item(db, 'shared'), { available: 6000, lastMoveId: 'other', updatedBy: 'unit', updatedAt: serverTimestamp() })
    batch.update(doc(db, 'groups/mls/loans/take3'), { quantityReturned: 2000, opIds: ['back3', 'back3'], state: 'partial', returnedAt: null, booked: 2000, rev: 3 })
    batch.set(doc(db, 'groups/mls/inventory/shared/calendar/days'), { days: { [on(0)]: 2000, [on(1)]: 2000, [on(2)]: 2000 }, lastOp: 'take3:3' })
    batch.set(doc(db, 'groups/mls/inventory/shared/moves/other'), {
      type: 'return', quantity: 1000, deltaTotal: 0, deltaAvailable: 1000, deltaDamaged: 0, unitId: 'troupe', loanId: 'take3',
      note: '', actorUid: 'unit', date: serverTimestamp(), ...facts('unit', 'shared', [], 8000, 6000),
    })
    await assertFails(batch.commit())
  })
})

describe('stock checks', () => {
  it('corrects the shelf figure and leaves what is out alone', async () => {
    await take(2, 3, { op: 'out' })
    await correctStock(as('unit'), 'unit', 'tents', 5, 4)
    expect(await read('tents')).toMatchObject({ total: 7000, available: 4000 })
    await correctStock(as('unit'), 'unit', 'tents', 4, 6, '', 'c2')
    await correctStock(as('unit'), 'unit', 'tents', 4, 6, '', 'c2')
    expect(await read('tents')).toMatchObject({ total: 9000, available: 6000 })
    expect(await read('loans/out')).toMatchObject({ quantityOut: 3000 })
  })

  it('refuses a count made on old figures, or by another unit', async () => {
    await expect(correctStock(as('unit'), 'unit', 'tents', 7, 2)).rejects.toBeInstanceOf(StockError)
    await assertFails(correctStock(as('other'), 'other', 'tents', 8, 2))
    await assertFails(correctStock(as('sub'), 'sub', 'tents', 8, 2))
  })
})

describe('booking for an activity', () => {
  it('holds own equipment once, then hands it over', async () => {
    await bookLoan(as('unit'), 'unit', 'tents', 'troupe', 3, day(0), day(2), 'camp_a')
    await bookLoan(as('unit'), 'unit', 'tents', 'troupe', 3, day(0), day(2), 'camp_a')
    expect(await held('tents')).toMatchObject({ [on(1)]: 3000 })
    expect(await read('tents')).toMatchObject({ available: 8000 })
    await collectLoan(as('unit'), 'unit', 'camp_a')
    expect(await read('tents')).toMatchObject({ available: 5000 })
  })

  it('never books beyond what exists, or another unit’s equipment', async () => {
    await expect(bookLoan(as('unit'), 'unit', 'tents', 'troupe', 9, day(1), day(2))).rejects.toBeInstanceOf(StockError)
    await assertFails(bookLoan(as('unit'), 'unit', 'stoves', 'troupe', 1, day(1), day(2)))
    await assertFails(bookLoan(as('other'), 'other', 'tents', 'troupe', 1, day(1), day(2)))
    await assertFails(bookLoan(as('sub'), 'sub', 'tents', 'troupe', 1, day(1), day(2)))
  })

  it('keeps activity lists to the unit that plans them', async () => {
    const activity = (by: string) => ({
      title: 'Camp', unitId: 'troupe', capacity: null, count: 0, lastMember: null, place: '', fromDate: new Date(), toDate: new Date(), lines: [], state: 'planned',
      createdBy: by, updatedAt: serverTimestamp(),
    })
    await assertSucceeds(setDoc(doc(as('unit'), 'groups/mls/activities/x'), activity('unit')))
    await assertFails(setDoc(doc(as('other'), 'groups/mls/activities/y'), activity('other')))
    await assertFails(getDoc(doc(as('other'), 'groups/mls/activities/x')))
    await assertSucceeds(getDoc(doc(as('chief'), 'groups/mls/activities/x')))
  })
})

describe('access to the whole inventory', () => {
  const paths = ['groups/mls/inventory/tents', 'groups/mls/needs/x', 'groups/mls/loans/x', 'groups/mls/activities/x', 'groups/mls/inventory/tents/calendar/days']

  it('is closed to anyone signed out, disabled or not yet approved', async () => {
    for (const uid of ['off', 'stranger']) {
      for (const path of paths) {
        await assertFails(getDoc(doc(as(uid), path)))
        await assertFails(setDoc(doc(as(uid), path), { state: 'open' }))
      }
    }
    const nobody = env.unauthenticatedContext().firestore()
    for (const path of paths) await assertFails(getDoc(doc(nobody, path)))
  })
})


describe('audit regressions', () => {
  it('does not let a booking made under a request’s id close or block that request', async () => {
    const id = await ask()
    // "unit" asked clan for stoves; a third unit tries to take over the request's id with its own item.
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      await setDoc(doc(db, 'groups/mls/access/third'), { role: 'unitLeader', unitIds: ['meute'], subUnitIds: [], enabled: true })
      await setDoc(doc(db, 'users/third'), { displayName: 'third' })
      await setDoc(doc(db, 'groups/mls/inventory/flags'), stored(['meute']))
    })
    await assertFails(bookLoan(as('third'), 'third', 'flags', 'meute', 1, day(1), day(2), id))
    expect(await read(`needs/${id}`)).toMatchObject({ state: 'open' })
    await approve(id, 1)
  })
})

describe('audit regressions: activities and lists', () => {
  it('frees what was reserved and withdraws what was asked, but not what is out', async () => {
    await bookLoan(as('unit'), 'unit', 'tents', 'troupe', 2, day(0), day(2), 'camp_a')
    await bookLoan(as('unit'), 'unit', 'tents', 'troupe', 1, day(0), day(2), 'camp_b')
    await collectLoan(as('unit'), 'unit', 'camp_b')
    const asked = await ask()
    for (const id of ['camp_a', 'camp_b', asked, 'never-made']) await releaseHold(as('unit'), id)
    expect(await read('loans/camp_a')).toMatchObject({ state: 'cancelled' })
    expect(await read('loans/camp_b')).toMatchObject({ state: 'open' })
    expect(await read(`needs/${asked}`)).toMatchObject({ state: 'closed' })
    expect(await held('tents')).toMatchObject({ [on(1)]: 1000 })
  })

  it('lets a leader read the current loans of their unit, and add lines without overwriting', async () => {
    const loans = collection(as('unit'), 'groups/mls/loans')
    const current = where('state', 'in', ['offered', 'declined', 'reserved', 'open', 'partial'])
    await assertSucceeds(getDocs(query(loans, where('borrowerUnitId', '==', 'troupe'), current)))
    await assertSucceeds(getDocs(query(loans, where('lenderUnitIds', 'array-contains', 'troupe'), current)))
    const ref = doc(as('unit'), 'groups/mls/activities/y')
    await setDoc(ref, { title: 'Camp', unitId: 'troupe', capacity: null, count: 0, lastMember: null, place: '', fromDate: new Date(), toDate: new Date(), lines: [], state: 'planned', createdBy: 'unit', updatedAt: serverTimestamp() })
    for (const key of ['a', 'b']) await assertSucceeds(updateDoc(ref, { lines: arrayUnion({ key }), updatedAt: serverTimestamp() }))
    expect(((await getDoc(ref)).data()!.lines as unknown[]).length).toBe(2)
    await assertFails(updateDoc(doc(as('other'), 'groups/mls/activities/y'), { state: 'done', updatedAt: serverTimestamp() }))
  })
})


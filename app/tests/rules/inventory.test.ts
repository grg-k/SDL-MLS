import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, collectionGroup, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  acceptOffer, answerNeed, checkOut, collectLoan, closeNeed, createItem, createNeed, declineOffer, logStock, reportLost, returnLoan, StockError, updateDetails, type NewNeed,
} from '../../src/data/inventoryOps'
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
    for (const id of ['aigles', 'lions']) await put(`groups/mls/subUnits/${id}`, { unitId: 'troupe' })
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
/** A day `n` days from today. */
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const items = (db: Firestore) => collection(db, 'groups/mls/inventory')
const item = (db: Firestore, id: string) => doc(db, `groups/mls/inventory/${id}`)

describe('inventory access', () => {
  it('lists a leader their units\u2019 and the group\u2019s equipment, and a CP their unit\u2019s', async () => {
    await assertSucceeds(getDocs(items(as('chief'))))
    await assertSucceeds(getDocs(query(items(as('unit')), where('unitIds', 'array-contains', 'troupe'))))
    await assertSucceeds(getDocs(query(items(as('unit')), where('unitIds', '==', []))))
    await assertFails(getDocs(items(as('unit'))))
    await assertFails(getDocs(query(items(as('unit')), where('unitIds', 'array-contains', 'clan'))))
    await assertSucceeds(getDocs(query(items(as('sub')), where('unitIds', 'array-contains', 'troupe'))))
    await assertFails(getDoc(item(as('sub'), 'shared')))
    await assertFails(getDoc(item(as('off'), 'tents')))
  })

  it('lets only managers share equipment between units', async () => {
    await assertSucceeds(createItem(as('chief'), 'chief', { ...details, unitIds: ['troupe', 'clan'] }, 5))
    await assertSucceeds(createItem(as('unit'), 'unit', { ...details, unitIds: ['troupe'] }, 0))
    await assertFails(createItem(as('unit'), 'unit', details, 5))
    await assertFails(createItem(as('unit'), 'unit', { ...details, unitIds: ['clan'] }, 5))
    await assertFails(createItem(as('unit'), 'unit', { ...details, unitIds: ['troupe', 'clan'] }, 5))
    await assertFails(createItem(as('sub'), 'sub', { ...details, unitIds: ['troupe'] }, 5))
    await assertFails(updateDetails(as('unit'), 'unit', 'tents', { ...details, unitIds: ['troupe', 'clan'] }))
    // The Chef de Groupe does not change what belongs to one unit.
    await assertFails(updateDetails(as('chief'), 'chief', 'tents', { ...details, unitIds: ['troupe', 'clan'] }))
    await assertSucceeds(updateDetails(as('chief'), 'chief', 'pots', { ...details, unitIds: ['troupe', 'clan'] }))
    // Nobody changes who owns something once it is added.
    await assertFails(updateDetails(as('chief'), 'chief', 'pots', { ...details, unitIds: ['clan', 'meute'] }))
    await assertFails(updateDetails(as('chief'), 'chief', 'pots', { ...details, unitIds: ['troupe'] }))
    await assertFails(updateDetails(as('chief'), 'chief', 'shared', { ...details, unitIds: ['troupe', 'clan'] }))
    await assertSucceeds(updateDetails(as('other'), 'other', 'pots', { ...details, unitIds: ['troupe', 'clan'], location: 'Cave' }))
  })

  it('refuses any quantity change that has no matching movement', async () => {
    const stamp = { updatedBy: 'chief', updatedAt: serverTimestamp() }
    await assertFails(updateDoc(item(as('chief'), 'shared'), { available: 3000, ...stamp }))
    await assertFails(updateDoc(item(as('chief'), 'shared'), { total: 20000, available: 20000, lastMoveId: 'none', ...stamp }))
    const db = as('chief')
    const lying = writeBatch(db)
    lying.update(item(db, 'shared'), { total: 20000, available: 20000, lastMoveId: 'x', ...stamp })
    lying.set(doc(db, 'groups/mls/inventory/shared/moves/x'), {
      type: 'add', quantity: 1000, deltaTotal: 1000, deltaAvailable: 1000, deltaDamaged: 0, unitId: null, loanId: null, note: '',
      actorUid: 'chief', date: serverTimestamp(), ...facts('chief', 'shared', [], 20000, 20000),
    })
    await assertFails(lying.commit())
  })

  it('cannot archive equipment that is on loan', async () => {
    await checkOut(as('unit'), 'unit', 'tents', 'troupe', 1, day(2))
    await expect(updateDetails(as('unit'), 'unit', 'tents', { ...details, unitIds: ['troupe'], active: false })).rejects.toBeInstanceOf(StockError)
  })
})

describe('patrouille equipment', () => {
  const own = { ...details, unitIds: ['troupe'], subUnitId: 'aigles' }

  it('is added and changed by its own CP, and only looked at by the chiefs', async () => {
    const id = await createItem(as('sub'), 'sub', own, 3)
    await assertSucceeds(updateDetails(as('sub'), 'sub', id, { ...own, location: 'Coffre' }))
    await assertSucceeds(logStock(as('sub'), 'sub', id, 'add', 1))
    await assertSucceeds(getDoc(item(as('unit'), id)))
    await assertFails(logStock(as('unit'), 'unit', id, 'add', 1))
    await assertFails(logStock(as('chief'), 'chief', id, 'add', 1))
    await assertFails(createItem(as('sub'), 'sub', { ...own, subUnitId: 'lions' }, 1))
    await assertFails(createItem(as('unit'), 'unit', own, 1))
    await assertFails(createItem(as('sub'), 'sub', { ...own, lendable: true }, 1))
    await assertSucceeds(updateDetails(as('sub'), 'sub', id, { ...own, location: 'Coffre', active: false }))
  })
})

describe('quick log', () => {
  it('follows what was added, used, damaged, repaired and thrown away', async () => {
    const log = (type: Parameters<typeof logStock>[3], q: number) => logStock(as('unit'), 'unit', 'tents', type, q)
    await log('add', 2)
    await log('missing', 3)
    await log('damage', 4)
    await log('repair', 1)
    await log('discard', 2)
    expect(await read('tents')).toMatchObject({ total: 5000, available: 4000, damaged: 1000 })
  })

  it('keeps kilos exact and refuses halves of pieces', async () => {
    await logStock(as('chief'), 'chief', 'rice', 'use', 0.1)
    await logStock(as('chief'), 'chief', 'rice', 'use', 0.2)
    expect(await read('rice')).toMatchObject({ total: 7700, available: 7700 })
    await expect(logStock(as('unit'), 'unit', 'tents', 'missing', 0.5)).rejects.toBeInstanceOf(StockError)
  })

  it('never goes below zero', async () => {
    await expect(logStock(as('unit'), 'unit', 'tents', 'missing', 9)).rejects.toBeInstanceOf(StockError)
    await expect(logStock(as('unit'), 'unit', 'tents', 'repair', 1)).rejects.toBeInstanceOf(StockError)
    await expect(logStock(as('unit'), 'unit', 'tents', 'missing', -1)).rejects.toBeInstanceOf(StockError)
  })

  it('is for the owners only', async () => {
    await assertFails(logStock(as('unit'), 'unit', 'stoves', 'missing', 1))
    await assertFails(logStock(as('unit'), 'unit', 'shared', 'missing', 1))
    await assertFails(logStock(as('sub'), 'sub', 'tents', 'missing', 1))
    await assertSucceeds(logStock(as('other'), 'other', 'pots', 'damage', 1))
  })

  it('keeps the earliest expiry date', async () => {
    const date = async () => (await read('rice')).expiryDate?.toDate().toISOString().slice(0, 10)
    await logStock(as('chief'), 'chief', 'rice', 'add', 1, '', '2027-03-01')
    await logStock(as('chief'), 'chief', 'rice', 'add', 1, '', '2027-06-01')
    expect(await date()).toBe('2027-03-01')
    await logStock(as('chief'), 'chief', 'rice', 'add', 1, '', '2027-02-01')
    expect(await date()).toBe('2027-02-01')
  })
})

const need: NewNeed = {
  itemId: null, what: 'Tentes', quantity: 3, measure: 'piece', fromDate: day(3), toDate: day(5), borrowerUnitId: 'troupe', toUnitIds: [], note: '',
}
const ask = (over: Partial<NewNeed> = {}) => createNeed(as('unit'), 'unit', { ...need, ...over })

describe('saying what a unit needs', () => {
  it('can be anything, listed or not, but only for one\u2019s own unit', async () => {
    const id = await ask({ what: 'Une grande b\u00e2che' })
    expect(await read(`needs/${id}`)).toMatchObject({ state: 'open', quantity: 3000 })
    await assertFails(ask({ borrowerUnitId: 'clan' }))
    await assertFails(ask({ fromDate: day(5), toDate: day(3) }))
    await assertFails(createNeed(as('sub'), 'sub', need))
    await assertFails(closeNeed(as('other'), id))
    await assertSucceeds(closeNeed(as('unit'), id))
  })

  it('is answered only by a unit that was asked, and never by the borrower', async () => {
    const id = await ask({ toUnitIds: ['clan'] })
    await assertFails(answerNeed(as('unit'), 'unit', id, 'troupe', 3))
    await assertFails(answerNeed(as('other'), 'other', id, 'meute', 3))
    await assertSucceeds(answerNeed(as('other'), 'other', id, 'clan', 3))
    const elsewhere = await ask({ toUnitIds: ['meute'] })
    await assertFails(answerNeed(as('other'), 'other', elsewhere, 'clan', 3))
  })
})

describe('lending between units', () => {
  const offer = async (itemId: string | null = 'stoves', quantity = 3) =>
    answerNeed(as('other'), 'other', await ask(), 'clan', quantity, itemId)

  it('needs both sides: the owners offer, the borrower accepts', async () => {
    const loan = await offer()
    expect(await read('stoves')).toMatchObject({ available: 8000 })
    await assertFails(acceptOffer(as('other'), 'other', loan))
    await acceptOffer(as('unit'), 'unit', loan)
    expect(await read(`loans/${loan}`)).toMatchObject({ state: 'reserved', decidedBy: 'unit' })
    expect(await read('stoves')).toMatchObject({ available: 8000 })
    await acceptOffer(as('unit'), 'unit', loan)
    // Only a reservation until it is handed over, so there is nothing to return yet.
    await expect(returnLoan(as('unit'), 'unit', loan, 1)).rejects.toBeInstanceOf(StockError)
  })

  it('cannot be taken without an offer', async () => {
    await assertFails(checkOut(as('unit'), 'unit', 'stoves', 'troupe', 1, day(2)))
    await assertFails(checkOut(as('other'), 'other', 'stoves', 'troupe', 1, day(2)))
    await assertFails(checkOut(as('chief'), 'chief', 'stoves', 'troupe', 1, day(2)))
    await assertSucceeds(checkOut(as('chief'), 'chief', 'shared', 'troupe', 1, day(2)))
  })

  it('works for things that are in no inventory', async () => {
    const need = await ask()
    const loan = await answerNeed(as('other'), 'other', need, 'clan', 2)
    await assertSucceeds(acceptOffer(as('unit'), 'unit', loan, need))
    expect(await read(`needs/${need}`)).toMatchObject({ state: 'closed' })
    await assertSucceeds(collectLoan(as('other'), 'other', loan))
    await assertFails(returnLoan(as('unit'), 'unit', loan, 2))
    await assertSucceeds(returnLoan(as('other'), 'other', loan, 1))
    await assertSucceeds(reportLost(as('other'), 'other', loan, 1))
    expect(await read(`loans/${loan}`)).toMatchObject({ state: 'closed', quantityReturned: 1000, quantityLost: 1000 })
  })

  it('can be turned down, withdrawn, or answered with "we cannot"', async () => {
    const first = await offer()
    await assertSucceeds(declineOffer(as('unit'), 'unit', first))
    const second = await offer()
    await assertSucceeds(declineOffer(as('other'), 'other', second))
    await expect(acceptOffer(as('unit'), 'unit', second)).rejects.toBeInstanceOf(StockError)
    const no = await answerNeed(as('other'), 'other', await ask(), 'clan', 0)
    expect(await read(`loans/${no}`)).toMatchObject({ state: 'declined', quantityOut: 0 })
    expect(await read('stoves')).toMatchObject({ available: 8000 })
  })

  it('stays open until the owners confirm it is back', async () => {
    const loan = await offer()
    await acceptOffer(as('unit'), 'unit', loan)
    // The offer is for later days; handing over is tested with the reservations.
    await env.withSecurityRulesDisabled(async (c) => {
      await updateDoc(doc(c.firestore(), `groups/mls/loans/${loan}`), { startDay: Math.floor(Date.now() / 86_400_000), state: 'reserved' })
      await setDoc(doc(c.firestore(), 'groups/mls/inventory/stoves/calendar/days'), {
        days: Object.fromEntries([0, 1, 2].map((i) => [String(Math.floor(Date.now() / 86_400_000) + i), 3000])), lastOp: `${loan}:1`,
      })
    })
    await collectLoan(as('other'), 'other', loan)
    await assertFails(returnLoan(as('unit'), 'unit', loan, 3))
    await assertFails(reportLost(as('unit'), 'unit', loan, 3))
    await returnLoan(as('other'), 'other', loan, 1, 1)
    expect(await read('stoves')).toMatchObject({ available: 6000, damaged: 1000 })
    expect(await read(`loans/${loan}`)).toMatchObject({ state: 'partial' })
    await reportLost(as('other'), 'other', loan, 1)
    expect(await read('stoves')).toMatchObject({ total: 7000, available: 6000, damaged: 1000 })
    expect(await read(`loans/${loan}`)).toMatchObject({ state: 'closed' })
  })

  it('shows offers and loans to the two units concerned only', async () => {
    await offer()
    const loans = (db: Firestore) => collection(db, 'groups/mls/loans')
    await assertSucceeds(getDocs(query(loans(as('unit')), where('borrowerUnitId', '==', 'troupe'))))
    await assertSucceeds(getDocs(query(loans(as('other')), where('lenderUnitIds', 'array-contains', 'clan'))))
    await assertSucceeds(getDocs(query(loans(as('chief')), where('state', 'in', ['offered', 'declined', 'reserved', 'open', 'partial']))))
    await assertFails(getDocs(loans(as('unit'))))
    await assertFails(getDocs(query(loans(as('other')), where('borrowerUnitId', '==', 'troupe'))))
    await assertFails(getDocs(query(loans(as('sub')), where('borrowerUnitId', '==', 'troupe'))))
  })
})

describe('taking out and returning', () => {
  it('takes group stock without asking, and the borrower records its return', async () => {
    const loan = await checkOut(as('unit'), 'unit', 'shared', 'troupe', 5, day(5))
    expect(await read('shared')).toMatchObject({ total: 8000, available: 3000 })
    await returnLoan(as('unit'), 'unit', loan, 2, 1)
    await returnLoan(as('unit'), 'unit', loan, 2)
    expect(await read('shared')).toMatchObject({ available: 7000, damaged: 1000 })
    expect(await read(`loans/${loan}`)).toMatchObject({ state: 'closed' })
  })

  it('refuses taking too many and returning too many', async () => {
    await expect(checkOut(as('unit'), 'unit', 'tents', 'troupe', 9, day(2))).rejects.toBeInstanceOf(StockError)
    const loan = await checkOut(as('unit'), 'unit', 'tents', 'troupe', 2, day(2))
    await expect(returnLoan(as('unit'), 'unit', loan, 2, 1)).rejects.toBeInstanceOf(StockError)
    await returnLoan(as('unit'), 'unit', loan, 2)
    await expect(returnLoan(as('unit'), 'unit', loan, 1)).rejects.toBeInstanceOf(StockError)
  })

  it('refuses a loan figure changed without the stock, or an over-return written by hand', async () => {
    const loan = await checkOut(as('unit'), 'unit', 'tents', 'troupe', 2, day(2))
    const db = as('unit')
    const ref = doc(db, `groups/mls/loans/${loan}`)
    await assertFails(updateDoc(ref, { quantityReturned: 2000, state: 'closed', returnedAt: new Date() }))
    const batch = writeBatch(db)
    batch.update(item(db, 'tents'), { available: 9000, lastMoveId: 'x', updatedBy: 'unit', updatedAt: serverTimestamp() })
    batch.update(ref, { quantityReturned: 3000, state: 'closed', returnedAt: new Date() })
    batch.set(doc(db, 'groups/mls/inventory/tents/moves/x'), {
      type: 'return', quantity: 3000, deltaTotal: 0, deltaAvailable: 3000, deltaDamaged: 0, unitId: 'troupe', loanId: loan,
      note: '', actorUid: 'unit', date: serverTimestamp(), ...facts('unit', 'tents', ['troupe'], 8000, 9000),
    })
    await assertFails(batch.commit())
  })
})

describe('concurrent changes', () => {
  it('never lends more than there is when several people act at once', async () => {
    const results = await Promise.allSettled([
      checkOut(as('unit'), 'unit', 'shared', 'troupe', 5, day(2)),
      checkOut(as('other'), 'other', 'shared', 'clan', 5, day(2)),
      checkOut(as('chief'), 'chief', 'shared', 'troupe', 3, day(2)),
    ])
    const lent = results.reduce((sum, r, i) => sum + (r.status === 'fulfilled' ? [5, 5, 3][i]! : 0), 0)
    expect(lent).toBeLessThanOrEqual(8)
    expect(lent).toBeGreaterThan(0)
    expect((await read('shared')).available).toBe((8 - lent) * 1000)
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toBeInstanceOf(StockError)
  })

  it('counts a loan only once when returned twice at once', async () => {
    const loan = await checkOut(as('unit'), 'unit', 'tents', 'troupe', 4, day(2))
    const results = await Promise.allSettled([returnLoan(as('unit'), 'unit', loan, 4), returnLoan(as('chief'), 'chief', loan, 4)])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await read('tents')).toMatchObject({ total: 8000, available: 8000 })
  })
})

describe('checks', () => {
  const check = (uid: string, unitId: string | null) => ({
    checkedBy: uid, unitId, condition: 'good', countedQty: 7000, date: serverTimestamp(), note: '',
  })
  const at = (db: Firestore, itemId: string) => doc(db, `groups/mls/inventory/${itemId}/checks/c`)

  it('lets a CP record a check of their unit without touching the stock', async () => {
    await assertSucceeds(setDoc(at(as('sub'), 'pots'), check('sub', 'troupe')))
    await assertFails(setDoc(at(as('sub'), 'stoves'), check('sub', 'troupe')))
    await assertFails(setDoc(at(as('sub'), 'shared'), check('sub', null)))
    expect(await read('pots')).toMatchObject({ total: 8000, available: 8000 })
  })
})

describe('permanent history', () => {
  const history = async (itemId: string) => {
    let entries: Record<string, any>[] = []
    await env.withSecurityRulesDisabled(async (c) => {
      entries = (await getDocs(collection(c.firestore(), `groups/mls/inventory/${itemId}/moves`))).docs.map((d) => d.data())
    })
    return entries
  }
  const all = (db: Firestore) => collectionGroup(db, 'moves')
  const tent = { ...details, unitIds: ['troupe'], name: 'Lampe' }

  it('records renames and archiving, keeping earlier entries as they were', async () => {
    await logStock(as('unit'), 'unit', 'pots', 'add', 1)
    const moved = { ...tent, name: 'Tente bleue', unitIds: ['troupe', 'clan'] }
    await updateDetails(as('chief'), 'chief', 'pots', moved)
    await updateDetails(as('chief'), 'chief', 'pots', { ...moved, active: false })
    const entries = await history('pots')
    expect(entries.find((e) => e.type === 'add')).toMatchObject({ itemName: 'Lampe', ownerUnitIds: ['troupe', 'clan'], actorName: 'unit', totalAfter: 9000 })
    expect(entries.filter((e) => e.type === 'details')).toHaveLength(2)
    expect(entries.find((e) => e.changes?.after.name === 'Tente bleue' && e.changes.before.name === 'Lampe')).toBeTruthy()
    const mine = await getDocs(query(all(as('unit')), where('ownerUnitIds', 'array-contains', 'troupe')))
    expect(mine.docs.map((d) => d.data().type).sort()).toEqual(['add', 'details', 'details'])
    await assertSucceeds(getDocs(collection(as('other'), 'groups/mls/inventory/pots/moves')))
  })

  it('shows the history across items to managers, and to leaders only for their units', async () => {
    await logStock(as('other'), 'other', 'stoves', 'add', 1)
    await assertSucceeds(getDocs(all(as('chief'))))
    await assertSucceeds(getDocs(query(all(as('unit')), where('unitId', '==', 'troupe'))))
    await assertFails(getDocs(all(as('unit'))))
    await assertFails(getDocs(query(all(as('unit')), where('ownerUnitIds', 'array-contains', 'clan'))))
    await assertFails(getDocs(query(all(as('sub')), where('unitId', '==', 'troupe'))))
  })

  it('refuses a rename without its entry, an invented name and another kind', async () => {
    const stamp = { updatedBy: 'unit', updatedAt: serverTimestamp() }
    await assertFails(updateDoc(item(as('unit'), 'tents'), { name: 'Autre', ...stamp }))
    await assertFails(updateDoc(item(as('unit'), 'tents'), { condition: 'worn', ...stamp }))
    await assertFails(updateDoc(item(as('unit'), 'tents'), { kind: 'consumable', ...stamp }))
    const forge = (over: object) => {
      const db = as('unit')
      const batch = writeBatch(db)
      batch.update(item(db, 'tents'), { total: 9000, available: 9000, lastMoveId: 'f', ...stamp })
      batch.set(doc(db, 'groups/mls/inventory/tents/moves/f'), {
        type: 'add', quantity: 1000, deltaTotal: 1000, deltaAvailable: 1000, deltaDamaged: 0, unitId: null, loanId: null, note: '',
        actorUid: 'unit', date: serverTimestamp(), ...facts('unit', 'tents', ['troupe'], 9000, 9000), ...over,
      })
      return batch.commit()
    }
    await assertFails(forge({ actorName: 'Someone else' }))
    await assertFails(forge({ itemName: 'Autre' }))
    await assertFails(forge({ totalAfter: 8000 }))
    await assertFails(forge({ ownerUnitIds: ['clan'] }))
    await assertSucceeds(forge({}))
    await assertFails(updateDoc(doc(as('chief'), 'groups/mls/inventory/tents/moves/f'), { note: 'changed' }))
  })

  it('keeps used-up for consumables and repairs for equipment', async () => {
    await expect(logStock(as('unit'), 'unit', 'tents', 'use', 1)).rejects.toBeInstanceOf(StockError)
    await expect(logStock(as('chief'), 'chief', 'rice', 'repair', 1)).rejects.toBeInstanceOf(StockError)
    await assertSucceeds(logStock(as('unit'), 'unit', 'tents', 'missing', 1))
  })

  it('keeps a marked object single', async () => {
    await assertSucceeds(createItem(as('chief'), 'chief', { ...details, code: 'GE-01' }, 1))
    await assertFails(createItem(as('chief'), 'chief', { ...details, code: 'GE-02' }, 2))
    await assertFails(createItem(as('chief'), 'chief', { ...details, code: 'GE-03', kind: 'consumable' }, 1))
  })

  it('lets only the item\u2019s managers add a small picture', async () => {
    const photo = (uid: string, data: string) =>
      setDoc(doc(as(uid), 'groups/mls/inventory/tents/photo/main'), { data, updatedBy: uid, updatedAt: serverTimestamp() })
    await assertSucceeds(photo('unit', 'data:image/webp;base64,AAAA'))
    await assertFails(photo('other', 'data:image/webp;base64,AAAA'))
    await assertFails(photo('unit', 'data:text/html;base64,AAAA'))
    await assertFails(photo('unit', `data:image/jpeg;base64,${'A'.repeat(60000)}`))
    await assertSucceeds(getDoc(doc(as('other'), 'groups/mls/inventory/tents/photo/main')))
    await assertFails(getDoc(doc(as('sub'), 'groups/mls/inventory/shared/photo/main')))
  })
})

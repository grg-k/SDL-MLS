// Every change to a quantity is written together with a movement entry, in one
// transaction. The rules refuse one without the other.
// The database is a parameter so the rules tests run exactly this code.
import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Transaction,
} from 'firebase/firestore'
import { GROUP_ID } from '../auth/model'
import { isWhole, logTypes, type Item, SCALE, toStored, TRACKED, type ItemDetails, type LogType, type Measure, type MoveType, type Need } from '../inventory/model'
import { fromDay, toDay } from '../members/day'
import { today } from '../attendance/model'
import { dayNumber, MAX_LOAN_DAYS, peak, shift, span, type Calendar } from '../inventory/calendar'

export class StockError extends Error {}

/**
 * Names one entry. Whoever sends the same id again (double click, retry after a lost
 * connection) gets the first result back instead of a second entry.
 */
export const newOperationId = (db: Firestore) => doc(collection(db, 'operations')).id

export const inventoryPath = `groups/${GROUP_ID}/inventory`
export const loansPath = `groups/${GROUP_ID}/loans`
export const needsPath = `groups/${GROUP_ID}/needs`
export const calendarRef = (db: Firestore, itemId: string) => doc(db, inventoryPath, itemId, 'calendar', 'days')

const itemRef = (db: Firestore, itemId: string) => doc(db, inventoryPath, itemId)
const moveRef = (db: Firestore, itemId: string, id = newOperationId(db)) => doc(db, inventoryPath, itemId, 'moves', id)
const loanRef = (db: Firestore, loanId: string) => doc(db, loansPath, loanId)
const stamp = (uid: string) => ({ updatedBy: uid, updatedAt: serverTimestamp() })

/** A quantity as stored, refusing negatives and halves of things that cannot be halved. */
function amount(quantity: number, measure: Measure, zeroAllowed = false) {
  const stored = toStored(quantity)
  if (!Number.isFinite(quantity) || stored < 0 || (!zeroAllowed && stored === 0) || (isWhole(measure) && stored % SCALE !== 0)) {
    throw new StockError()
  }
  return stored
}

type Deltas = { total?: number; available?: number; damaged?: number }

/** The name history entries carry: the person's own profile, which the rules check. */
const actorName = async (t: Transaction, db: Firestore, uid: string): Promise<string> =>
  (await t.get(doc(db, 'users', uid))).data()?.displayName ?? ''

/** A history entry. It keeps the item's name, owners and resulting figures of that moment. */
function move(
  uid: string,
  name: string,
  itemId: string,
  after: DocumentData,
  type: MoveType,
  quantity: number,
  d: Deltas,
  unitId: string | null = null,
  loanId: string | null = null,
  note = '',
  changes: object | null = null,
) {
  return {
    type,
    quantity,
    deltaTotal: d.total ?? 0,
    deltaAvailable: d.available ?? 0,
    deltaDamaged: d.damaged ?? 0,
    totalAfter: after.total,
    availableAfter: after.available,
    damagedAfter: after.damaged,
    itemId,
    itemName: after.name,
    ownerUnitIds: after.unitIds,
    unitId,
    loanId,
    note: note.trim(),
    changes,
    actorUid: uid,
    actorName: name,
    date: serverTimestamp(),
  }
}

const fields = (d: ItemDetails) => ({
  name: d.name.trim(),
  categoryId: d.categoryId,
  unitIds: d.unitIds,
  ...(d.subUnitId ? { subUnitId: d.subUnitId } : {}),
  kind: d.kind,
  measure: d.measure,
  condition: d.condition,
  code: d.code.trim(),
  responsible: d.responsible.trim(),
  lendable: d.lendable,
  needsApproval: d.needsApproval,
  minStock: amount(d.minStock, d.measure, true),
  location: d.location.trim(),
  expiryDate: fromDay(d.expiryDate),
  active: d.active,
})

/**
 * When two people change the same item at once, the second write can be refused
 * before the SDK retries it, so it is read again and retried a few times.
 */
export async function transaction(db: Firestore, body: (t: Transaction) => Promise<void>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runTransaction(db, body)
    } catch (error) {
      if (attempt >= 4 || (error as { code?: string }).code !== 'permission-denied') throw error
    }
  }
}

async function readItem(t: Transaction, db: Firestore, itemId: string): Promise<DocumentData> {
  const item = (await t.get(itemRef(db, itemId))).data()
  if (!item) throw new StockError()
  return item
}

/** Applies a change of quantities to the item, pointing it at the movement that explains it. */
function apply(t: Transaction, db: Firestore, uid: string, itemId: string, item: DocumentData, entryId: string, d: Deltas, extra: object = {}) {
  const next = {
    total: item.total + (d.total ?? 0),
    available: item.available + (d.available ?? 0),
    damaged: item.damaged + (d.damaged ?? 0),
  }
  if (next.total < 0 || next.available < 0 || next.damaged < 0) throw new StockError()
  t.update(itemRef(db, itemId), { ...next, ...extra, lastMoveId: entryId, ...stamp(uid) })
  return { ...item, ...next }
}

export async function createItem(db: Firestore, uid: string, details: ItemDetails, quantity: number, op = newOperationId(db)) {
  const q = amount(quantity, details.measure, true)
  await transaction(db, async (t) => {
    if ((await t.get(itemRef(db, op))).exists()) return
    const name = await actorName(t, db, uid)
    const item = { ...fields(details), total: q, available: q, damaged: 0 }
    t.set(itemRef(db, op), { ...item, lastMoveId: op, ...stamp(uid) })
    t.set(moveRef(db, op, op), move(uid, name, op, item, 'create', q, { total: q, available: q }))
  })
  return op
}

/** Changes the description. Renames, transfers, moves and archiving stay in the history. */
export async function updateDetails(db: Firestore, uid: string, itemId: string, details: ItemDetails) {
  await transaction(db, async (t) => {
    const item = await readItem(t, db, itemId)
    // Nothing on loan can be archived.
    if (!details.active && item.available + item.damaged !== item.total) throw new StockError()
    // Nor anything still reserved. This one is checked by the app only.
    if (!details.active && item.active) {
      const held = Object.entries(await readCalendar(t, db, itemId))
      if (held.some(([day, quantity]) => Number(day) >= dayNumber(today()) && quantity > 0)) throw new StockError()
    }
    const next = fields(details)
    const snapshot = (source: DocumentData) => Object.fromEntries(TRACKED.map((key) => [key, source[key]]))
    const before = snapshot(item)
    const after = snapshot(next)
    if (JSON.stringify(before) === JSON.stringify(after)) {
      t.update(itemRef(db, itemId), { ...next, ...stamp(uid) })
      return
    }
    const entry = moveRef(db, itemId)
    const name = await actorName(t, db, uid)
    t.update(itemRef(db, itemId), { ...next, lastMoveId: entry.id, ...stamp(uid) })
    t.set(entry, move(uid, name, itemId, { ...item, ...next }, 'details', 0, {}, null, null, '', { before, after }))
  })
}

const EFFECTS: Record<LogType, (q: number) => Deltas> = {
  add: (q) => ({ total: q, available: q }),
  use: (q) => ({ total: -q, available: -q }),
  damage: (q) => ({ available: -q, damaged: q }),
  repair: (q) => ({ available: q, damaged: -q }),
  discard: (q) => ({ total: -q, damaged: -q }),
  missing: (q) => ({ total: -q, available: -q }),
}

/** Removing an item archives it: the history stays, and it can be brought back. */
export function setActive(db: Firestore, uid: string, item: Item, active: boolean) {
  const { name, categoryId, unitIds, subUnitId, kind, measure, condition, code, responsible, lendable, needsApproval, minStock, location, expiryDate } = item
  return updateDetails(db, uid, item.id, { name, categoryId, unitIds, subUnitId, kind, measure, condition, code, responsible, lendable, needsApproval, minStock, location, expiryDate, active })
}

/** "We added, used, damaged, repaired, lost or threw away this much." */
export async function logStock(db: Firestore, uid: string, itemId: string, type: LogType, quantity: number, note = '', expiry: string | null = null, op = newOperationId(db)) {
  const entry = moveRef(db, itemId, op)
  await transaction(db, async (t) => {
    if ((await t.get(entry)).exists()) return
    const item = await readItem(t, db, itemId)
    const q = amount(quantity, item.measure)
    if (!logTypes(item.kind).includes(type)) throw new StockError()
    const current = toDay(item.expiryDate)
    // With several deliveries on the shelf, the date to watch is the earliest one.
    const earlier = type === 'add' && expiry && (!current || expiry < current) ? { expiryDate: fromDay(expiry) } : {}
    const name = await actorName(t, db, uid)
    const after = apply(t, db, uid, itemId, item, entry.id, EFFECTS[type](q), earlier)
    t.set(entry, move(uid, name, itemId, after, type, q, EFFECTS[type](q), null, null, note))
  })
}

/**
 * A stock check found another figure on the shelf. Refused if the stock moved since the
 * person looked, so a count never overwrites someone else's change. What is out on loan
 * or damaged is left as it is.
 */
export async function correctStock(db: Firestore, uid: string, itemId: string, expected: number, counted: number, note = '', op = newOperationId(db)) {
  const entry = moveRef(db, itemId, op)
  await transaction(db, async (t) => {
    if ((await t.get(entry)).exists()) return
    const item = await readItem(t, db, itemId)
    const delta = amount(counted, item.measure, true) - item.available
    if (item.available !== toStored(expected)) throw new StockError()
    if (delta === 0) return
    const name = await actorName(t, db, uid)
    const deltas = { total: delta, available: delta }
    const after = apply(t, db, uid, itemId, item, entry.id, deltas)
    t.set(entry, move(uid, name, itemId, after, 'correct', Math.abs(delta), deltas, null, null, note))
  })
}

const newLoan = (uid: string, fields: object) => ({
  needId: null,
  itemId: null,
  quantityReturned: 0,
  quantityLost: 0,
  createdBy: uid,
  decidedBy: null,
  createdAt: serverTimestamp(),
  checkoutAt: null,
  returnedAt: null,
  // Returns already recorded, so none counts twice.
  opIds: [],
  // What the loan holds in the item's calendar, and how often that changed.
  startDay: 0,
  days: 0,
  booked: 0,
  rev: 0,
  ...fields,
})

const readCalendar = async (t: Transaction, db: Firestore, itemId: string): Promise<Calendar> =>
  (await t.get(calendarRef(db, itemId))).data()?.days ?? {}

/**
 * Holds (or frees) a loan's days in the item's calendar, refusing to promise more than
 * is usable on any of them. Returns the loan fields that go with it.
 */
function hold(
  t: Transaction,
  db: Firestore,
  item: DocumentData,
  calendar: Calendar,
  loanId: string,
  loan: { itemId: string; startDay: number; days: number; booked: number; rev: number },
  delta: number,
) {
  if (delta > 0 && peak(calendar, loan.startDay, loan.days) + delta > item.total - item.damaged) throw new StockError()
  const rev = loan.rev + 1
  t.set(calendarRef(db, loan.itemId), { days: shift(calendar, loan.startDay, loan.days, delta), lastOp: `${loanId}:${rev}` })
  return { booked: loan.booked + delta, rev }
}

/** The calendar days of a period, which must be one the rules can check. */
function period(from: string, to: string) {
  const days = span(from, to)
  if (!Number.isInteger(days) || days < 1 || days > MAX_LOAN_DAYS) throw new StockError()
  return { startDay: dayNumber(from), days }
}

/**
 * Takes equipment out straight away: one's own, shared, or free group stock. It is
 * held until the expected return date, and refused if reserved by someone else then.
 */
export async function checkOut(db: Firestore, uid: string, itemId: string, unitId: string, quantity: number, expected: string, op = newOperationId(db)) {
  const loan = loanRef(db, op)
  const entry = moveRef(db, itemId, op)
  const dates = period(today(), expected)
  await transaction(db, async (t) => {
    if ((await t.get(loan)).exists()) return
    const item = await readItem(t, db, itemId)
    const q = amount(quantity, item.measure)
    if (!item.active || q > item.available) throw new StockError()
    const calendar = await readCalendar(t, db, itemId)
    const name = await actorName(t, db, uid)
    const held = hold(t, db, item, calendar, op, { itemId, ...dates, booked: 0, rev: 0 }, q)
    const after = apply(t, db, uid, itemId, item, entry.id, { available: -q })
    t.set(
      loan,
      newLoan(uid, {
        itemId,
        name: item.name,
        measure: item.measure,
        lenderUnitIds: item.unitIds,
        borrowerUnitId: unitId,
        quantityOut: q,
        expectedReturnAt: fromDay(expected),
        state: 'open',
        decidedBy: uid,
        checkoutAt: serverTimestamp(),
        ...dates,
        ...held,
      }),
    )
    t.set(entry, move(uid, name, itemId, after, 'checkout', q, { available: -q }, unitId, loan.id))
  })
  return loan.id
}

/**
 * Sets one's own, shared or free group equipment aside for coming days. The id makes a
 * second press harmless.
 */
export async function bookLoan(db: Firestore, uid: string, itemId: string, unitId: string, quantity: number, from: string, to: string, loanId = newOperationId(db)) {
  const loan = loanRef(db, loanId)
  const dates = period(from, to)
  await transaction(db, async (t) => {
    if ((await t.get(loan)).exists()) return
    const item = await readItem(t, db, itemId)
    const q = amount(quantity, item.measure)
    if (!item.active) throw new StockError()
    const calendar = await readCalendar(t, db, itemId)
    const held = hold(t, db, item, calendar, loanId, { itemId, ...dates, booked: 0, rev: 0 }, q)
    t.set(
      loan,
      newLoan(uid, {
        itemId,
        name: item.name,
        measure: item.measure,
        lenderUnitIds: item.unitIds,
        borrowerUnitId: unitId,
        quantityOut: q,
        expectedReturnAt: fromDay(to),
        state: 'reserved',
        decidedBy: uid,
        ...dates,
        ...held,
      }),
    )
  })
  return loanId
}

export type NewNeed = Pick<Need, 'itemId' | 'what' | 'quantity' | 'measure' | 'fromDate' | 'toDate' | 'borrowerUnitId' | 'toUnitIds' | 'note'>

/** "We need…": a listed item, or anything described in words. */
export async function createNeed(db: Firestore, uid: string, need: NewNeed, op = newOperationId(db)) {
  const ref = doc(db, needsPath, op)
  const quantity = amount(need.quantity, need.measure)
  if (need.itemId) period(need.fromDate, need.toDate)
  await transaction(db, async (t) => {
    if ((await t.get(ref)).exists()) return
    t.set(ref, {
      ...need,
      what: need.what.trim(),
      note: need.note.trim(),
      quantity,
      fromDate: fromDay(need.fromDate),
      toDate: fromDay(need.toDate),
      requestedBy: uid,
      createdAt: serverTimestamp(),
      state: 'open',
    })
  })
  return op
}

export async function closeNeed(db: Firestore, needId: string) {
  const ref = doc(db, needsPath, needId)
  await transaction(db, async (t) => {
    if ((await t.get(ref)).data()?.state !== 'closed') t.update(ref, { state: 'closed' })
  })
}

const needDates = (need: DocumentData) => [toDay(need.fromDate)!, toDay(need.toDate)!] as const

/**
 * A unit's answer to a request in words: how much it can lend, or that it cannot. An
 * item from its inventory may be linked; it is held once the offer is accepted.
 */
export async function answerNeed(db: Firestore, uid: string, needId: string, unitId: string, quantity: number, itemId: string | null = null, op = newOperationId(db)) {
  const loan = loanRef(db, op)
  await transaction(db, async (t) => {
    if ((await t.get(loan)).exists()) return
    const need = (await t.get(doc(db, needsPath, needId))).data()
    if (need?.state !== 'open' || need.itemId) throw new StockError()
    const item = itemId ? await readItem(t, db, itemId) : null
    const q = amount(quantity, need.measure, true)
    if (item && (q === 0 || !item.active || item.measure !== need.measure || q > item.total)) throw new StockError()
    t.set(
      loan,
      newLoan(uid, {
        needId,
        itemId,
        name: item ? item.name : need.what,
        measure: need.measure,
        lenderUnitIds: item ? item.unitIds : [unitId],
        borrowerUnitId: need.borrowerUnitId,
        quantityOut: q,
        expectedReturnAt: need.toDate,
        state: q === 0 ? 'declined' : 'offered',
        ...(item ? period(...needDates(need)) : {}),
      }),
    )
  })
  return op
}

/**
 * The owners answer a request naming their item: reserve all or part of it, or refuse
 * with zero. The answer takes the request's id, so there can be only one.
 */
export async function approveRequest(db: Firestore, uid: string, needId: string, quantity: number) {
  const loan = loanRef(db, needId)
  await transaction(db, async (t) => {
    if ((await t.get(loan)).exists()) return
    const need = (await t.get(doc(db, needsPath, needId))).data()
    if (need?.state !== 'open' || !need.itemId) throw new StockError()
    const item = await readItem(t, db, need.itemId)
    const q = amount(quantity, need.measure, true)
    if (q > need.quantity || (q > 0 && !item.active)) throw new StockError()
    const dates = period(...needDates(need))
    const held = q > 0 ? hold(t, db, item, await readCalendar(t, db, need.itemId), needId, { itemId: need.itemId, ...dates, booked: 0, rev: 0 }, q) : {}
    t.set(
      loan,
      newLoan(uid, {
        needId,
        itemId: need.itemId,
        name: item.name,
        measure: need.measure,
        lenderUnitIds: item.unitIds,
        borrowerUnitId: need.borrowerUnitId,
        quantityOut: q,
        expectedReturnAt: need.toDate,
        decidedBy: uid,
        state: q === 0 ? 'declined' : 'reserved',
        ...dates,
        ...held,
      }),
    )
    t.update(doc(db, needsPath, needId), { state: 'closed' })
  })
  return needId
}

/** The second agreement to an offer: it becomes a reservation. */
export async function acceptOffer(db: Firestore, uid: string, loanId: string, closeNeedId: string | null = null) {
  await transaction(db, async (t) => {
    const loan = (await t.get(loanRef(db, loanId))).data()
    // Accepting what this person already accepted changes nothing.
    if (loan?.decidedBy === uid && !['offered', 'declined'].includes(loan.state)) return
    if (loan?.state !== 'offered') throw new StockError()
    let held = {}
    if (loan.itemId) {
      const item = await readItem(t, db, loan.itemId)
      if (!item.active) throw new StockError()
      held = hold(t, db, item, await readCalendar(t, db, loan.itemId), loanId, loan as never, loan.quantityOut)
    }
    t.update(loanRef(db, loanId), { state: 'reserved', decidedBy: uid, ...held })
    if (closeNeedId) t.update(doc(db, needsPath, closeNeedId), { state: 'closed' })
  })
}

/** The reserved equipment is handed over: from now on it is out. */
export async function collectLoan(db: Firestore, uid: string, loanId: string) {
  await transaction(db, async (t) => {
    const loan = (await t.get(loanRef(db, loanId))).data()
    if (loan && ['open', 'partial', 'closed'].includes(loan.state)) return
    if (loan?.state !== 'reserved') throw new StockError()
    if (loan.itemId) {
      const item = await readItem(t, db, loan.itemId)
      if (!item.active || loan.quantityOut > item.available) throw new StockError()
      const entry = moveRef(db, loan.itemId)
      const name = await actorName(t, db, uid)
      const after = apply(t, db, uid, loan.itemId, item, entry.id, { available: -loan.quantityOut })
      t.set(entry, move(uid, name, loan.itemId, after, 'checkout', loan.quantityOut, { available: -loan.quantityOut }, loan.borrowerUnitId, loanId))
    }
    t.update(loanRef(db, loanId), { state: 'open', checkoutAt: serverTimestamp() })
  })
}

/** Drops a reservation that will not be used, freeing its days. */
export async function cancelLoan(db: Firestore, loanId: string) {
  await transaction(db, async (t) => {
    const loan = (await t.get(loanRef(db, loanId))).data()
    if (loan?.state === 'cancelled') return
    if (loan?.state !== 'reserved') throw new StockError()
    let held = {}
    if (loan.itemId) {
      const item = await readItem(t, db, loan.itemId)
      held = hold(t, db, item, await readCalendar(t, db, loan.itemId), loanId, loan as never, -loan.booked)
    }
    t.update(loanRef(db, loanId), { state: 'cancelled', ...held })
  })
}

/**
 * An activity is finished or called off: what was reserved but never handed over is freed,
 * and requests still waiting are withdrawn. What is out stays out until it is returned.
 */
export async function releaseHold(db: Firestore, id: string) {
  const loan = (await getDoc(loanRef(db, id))).data()
  if (loan?.state === 'reserved') return cancelLoan(db, id)
  if (!loan && (await getDoc(doc(db, needsPath, id))).data()?.state === 'open') return closeNeed(db, id)
}

/** The borrower turns an offer down, or the lender takes it back. */
export async function declineOffer(db: Firestore, uid: string, loanId: string) {
  await transaction(db, async (t) => {
    const loan = (await t.get(loanRef(db, loanId))).data()
    if (loan?.state === 'declined' && loan.decidedBy === uid) return
    if (loan?.state !== 'offered') throw new StockError()
    t.update(loanRef(db, loanId), { state: 'declined', decidedBy: uid })
  })
}

async function settle(db: Firestore, uid: string, loanId: string, good: number, damaged: number, lost: number, op: string) {
  await transaction(db, async (t) => {
    const loan = (await t.get(loanRef(db, loanId))).data()
    if (loan?.opIds?.includes(op)) return
    if (!loan || (loan.state !== 'open' && loan.state !== 'partial')) throw new StockError()
    const g = amount(good, loan.measure, true)
    const d = amount(damaged, loan.measure, true)
    const l = amount(lost, loan.measure, true)
    const q = g + d + l
    const left = loan.quantityOut - loan.quantityReturned - loan.quantityLost - q
    if (q <= 0 || left < 0) throw new StockError()
    let held = {}
    if (loan.itemId) {
      const item = await readItem(t, db, loan.itemId)
      const calendar = await readCalendar(t, db, loan.itemId)
      const entry = moveRef(db, loan.itemId, op)
      const deltas = l ? { total: -l } : { available: g, damaged: d }
      const name = await actorName(t, db, uid)
      // What is back (or gone) is no longer held for the rest of the period.
      held = hold(t, db, item, calendar, loanId, loan as never, -q)
      const after = apply(t, db, uid, loan.itemId, item, entry.id, deltas)
      t.set(entry, move(uid, name, loan.itemId, after, l ? 'lost' : 'return', q, deltas, loan.borrowerUnitId, loanId))
    }
    t.update(loanRef(db, loanId), {
      ...(l ? { quantityLost: loan.quantityLost + l } : { quantityReturned: loan.quantityReturned + q }),
      state: left === 0 ? 'closed' : 'partial',
      returnedAt: left === 0 ? Timestamp.now() : null,
      opIds: [...(loan.opIds ?? []), op],
      ...held,
    })
  })
}

export const returnLoan = (db: Firestore, uid: string, loanId: string, good: number, damaged = 0, op = newOperationId(db)) =>
  settle(db, uid, loanId, good, damaged, 0, op)

/** What was used up or lost will not come back, which lowers the total. */
export const reportLost = (db: Firestore, uid: string, loanId: string, quantity: number, op = newOperationId(db)) =>
  settle(db, uid, loanId, 0, 0, quantity, op)

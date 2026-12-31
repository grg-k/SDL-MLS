import {
  collection,
  doc,
  getDoc,
  collectionGroup,
  getDocs,
  limit,
  orderBy,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore'
import { GROUP_ID, isCp, isManager, ledUnits, leadsUnits, type Session } from '../auth/model'
import { db } from '../firebase/app'
import { fromStored, toStored, type Check, type Item, type Loan, type Move, type Need, type Snapshot } from '../inventory/model'
import { toDay } from '../members/day'
import type { Unit } from '../members/model'
import type { Calendar } from '../inventory/calendar'
import { calendarRef, inventoryPath, loansPath, needsPath } from './inventoryOps'

type Active = Extract<Session, { status: 'active' }>

const toItem = (id: string, d: DocumentData): Item => ({
  id,
  name: d.name,
  categoryId: d.categoryId,
  unitIds: d.unitIds,
  subUnitId: d.subUnitId ?? null,
  kind: d.kind,
  condition: d.condition,
  code: d.code,
  responsible: d.responsible,
  lendable: d.lendable,
  needsApproval: d.needsApproval,
  measure: d.measure,
  total: fromStored(d.total),
  available: fromStored(d.available),
  damaged: fromStored(d.damaged),
  minStock: fromStored(d.minStock),
  location: d.location,
  expiryDate: toDay(d.expiryDate),
  active: d.active,
  // Not yet known for a write still on its way to the server.
  updatedAt: d.updatedAt?.toMillis() ?? Date.now(),
})

const toLoan = (id: string, x: DocumentData): Loan => ({
  id,
  needId: x.needId,
  itemId: x.itemId,
  name: x.name,
  measure: x.measure,
  lenderUnitIds: x.lenderUnitIds,
  borrowerUnitId: x.borrowerUnitId,
  quantityOut: fromStored(x.quantityOut),
  quantityReturned: fromStored(x.quantityReturned),
  quantityLost: fromStored(x.quantityLost),
  createdAt: x.createdAt?.toMillis() ?? Date.now(),
  expectedReturnAt: toDay(x.expectedReturnAt),
  startDay: x.startDay ?? 0,
  days: x.days ?? 0,
  state: x.state,
})

const toNeed = (id: string, x: DocumentData): Need => ({
  id,
  itemId: x.itemId ?? null,
  what: x.what,
  quantity: fromStored(x.quantity),
  measure: x.measure,
  fromDate: toDay(x.fromDate) ?? '',
  toDate: toDay(x.toDate) ?? '',
  borrowerUnitId: x.borrowerUnitId,
  toUnitIds: x.toUnitIds,
  note: x.note,
  createdAt: x.createdAt?.toMillis() ?? Date.now(),
  state: x.state,
})

const newestFirst = (a: { createdAt: number }, b: { createdAt: number }) => b.createdAt - a.createdAt

/** Whether this person manages the item itself. For display only; the rules decide. */
export const manages = (session: Active, item: Pick<Item, 'unitIds' | 'subUnitId'>) =>
  item.subUnitId
    ? isCp(session) && session.access!.subUnitIds.includes(item.subUnitId)
    : (item.unitIds.length !== 1 && isManager(session)) || item.unitIds.some((id) => ledUnits(session).includes(id))

/** Every unit's name, needed to show who owns or borrows equipment. */
export async function loadUnitNames(session: Active): Promise<Unit[]> {
  const units = collection(db, `groups/${GROUP_ID}/units`)
  const docs =
    session.access?.role === 'subUnitLeader' && !isManager(session)
      ? (await Promise.all(session.access.unitIds.map((id) => getDoc(doc(units, id))))).filter((d) => d.exists())
      : (await getDocs(units)).docs
  return docs.map((d) => ({ ...(d.data() as Omit<Unit, 'id'>), id: d.id })).sort((a, b) => a.order - b.order)
}

type Docs = QueryDocumentSnapshot[]

/** Follows several queries as one, calling back whenever anyone changes what they return. */
function live(queries: Query[], onDocs: (docs: Docs) => void, onError: () => void): Unsubscribe {
  if (queries.length === 0) {
    onDocs([])
    return () => {}
  }
  const latest = new Map<number, Docs>()
  const stops = queries.map((q, i) =>
    onSnapshot(
      q,
      (snapshot) => {
        latest.set(i, snapshot.docs)
        if (latest.size === queries.length) {
          onDocs([...new Map([...latest.values()].flat().map((d) => [d.ref.path, d])).values()])
        }
      },
      onError,
    ),
  )
  return () => stops.forEach((stop) => stop())
}

/** A manager sees everything; a unit leader their units' and the group's; a CP their unit's. */
function itemQueries(session: Active): Query[] {
  const items = collection(db, inventoryPath)
  if (isManager(session)) return [items]
  const access = session.access!
  const own = access.unitIds.map((id) => query(items, where('unitIds', 'array-contains', id)))
  return leadsUnits(session) ? [...own, query(items, where('unitIds', '==', []))] : own
}

const toItems = (docs: Docs) => docs.map((d) => toItem(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name))
/** A CP is not shown the other patrouilles' equipment. */
const mine = (session: Active, items: Item[]) =>
  isCp(session) ? items.filter((i) => !i.subUnitId || session.access!.subUnitIds.includes(i.subUnitId)) : items

export async function loadItems(session: Active): Promise<Item[]> {
  const snapshots = await Promise.all(itemQueries(session).map((q) => getDocs(q)))
  return mine(session, toItems([...new Map(snapshots.flatMap((s) => s.docs).map((d) => [d.id, d])).values()]))
}

export const watchItems = (session: Active, onItems: (items: Item[]) => void, onError: () => void) =>
  live(itemQueries(session), (docs) => onItems(mine(session, toItems(docs))), onError)

export const watchItem = (id: string, onItem: (item: Item | null) => void, onError: () => void) =>
  onSnapshot(doc(db, inventoryPath, id), (s) => onItem(s.exists() ? toItem(id, s.data()) : null), onError)

/** Open requests. Only leaders see them; which ones concern whom is decided on screen. */
export function watchNeeds(session: Active, onNeeds: (needs: Need[]) => void, onError: () => void) {
  const leader = isManager(session) || leadsUnits(session)
  const queries = leader ? [query(collection(db, needsPath), where('state', '==', 'open'))] : []
  return live(queries, (docs) => onNeeds(docs.map((d) => toNeed(d.id, d.data())).sort(newestFirst)), onError)
}

/** Offers, refusals and everything not yet back, for the units this person leads. */
export function watchLoans(session: Active, onLoans: (loans: Loan[]) => void, onError: () => void) {
  const loans = collection(db, loansPath)
  const current = ['offered', 'declined', 'reserved', 'open', 'partial']
  let queries: Query[] = []
  if (isManager(session)) queries = [query(loans, where('state', 'in', current))]
  else if (leadsUnits(session)) {
    queries = session.access!.unitIds.flatMap((id) => [
      // Finished loans are not read: they would add up for ever.
      query(loans, where('borrowerUnitId', '==', id), where('state', 'in', current)),
      query(loans, where('lenderUnitIds', 'array-contains', id), where('state', 'in', current)),
    ])
  }
  return live(
    queries,
    (docs) => onLoans(docs.map((d) => toLoan(d.id, d.data())).sort(newestFirst)),
    onError,
  )
}

const toMove = (id: string, x: DocumentData): Move => {
  const snapshot = (s: DocumentData) => s as Snapshot
  return {
    id,
    itemId: x.itemId,
    itemName: x.itemName,
    type: x.type,
    quantity: fromStored(x.quantity),
    deltaDamaged: fromStored(x.deltaDamaged),
    availableAfter: fromStored(x.availableAfter),
    totalAfter: fromStored(x.totalAfter),
    unitId: x.unitId,
    actorName: x.actorName,
    note: x.note,
    changes: x.changes ? { before: snapshot(x.changes.before), after: snapshot(x.changes.after) } : null,
    date: x.date?.toMillis() ?? Date.now(),
  }
}

async function movesFrom(queries: Query[]): Promise<Move[]> {
  const snapshots = await Promise.all(queries.map((q) => getDocs(q)))
  const docs = [...new Map(snapshots.flatMap((s) => s.docs).map((d) => [d.ref.path, d])).values()]
  return docs.map((d) => toMove(d.id, d.data())).sort((a, b) => b.date - a.date)
}

const leaderUnits = ledUnits

/** The item's history: everything for its managers, else the entries of one's own units. */
export function loadMoves(session: Active, item: Item): Promise<Move[]> {
  const list = collection(db, inventoryPath, item.id, 'moves')
  return movesFrom(manages(session, item) ? [list] : leaderUnits(session).map((id) => query(list, where('unitId', '==', id))))
}

/** How many recent entries the history page reads at most, to stay within the free quota. */
export const HISTORY_LIMIT = 300

/** Recent history across items: all of it for a manager, else what concerns one's units. */
export function loadHistory(session: Active): Promise<Move[]> {
  const all = collectionGroup(db, 'moves')
  const recent = [orderBy('date', 'desc'), limit(HISTORY_LIMIT)] as const
  if (isManager(session)) return movesFrom([query(all, ...recent)])
  return movesFrom(
    leaderUnits(session).flatMap((id) => [
      query(all, where('ownerUnitIds', 'array-contains', id), ...recent),
      query(all, where('unitId', '==', id), ...recent),
    ]),
  )
}

/** A CP's checks belong to their unit; a manager's to none. */
const checkUnit = (session: Active, item: Item) =>
  manages(session, item) ? null : (session.access?.unitIds.find((id) => item.unitIds.includes(id)) ?? null)

export async function loadChecks(session: Active, item: Item): Promise<Check[]> {
  const list = collection(db, inventoryPath, item.id, 'checks')
  const unit = checkUnit(session, item)
  if (!manages(session, item) && (session.access?.role !== 'subUnitLeader' || !unit)) return []
  const snapshot = await getDocs(manages(session, item) ? list : query(list, where('unitId', '==', unit)))
  return snapshot.docs
    .map((d) => {
      const x = d.data()
      return { id: d.id, condition: x.condition, countedQty: fromStored(x.countedQty), date: x.date?.toMillis() ?? 0, note: x.note }
    })
    .sort((a, b) => b.date - a.date)
}

/** A check records what was seen. It never changes the stock. */
export async function addCheck(session: Active, item: Item, check: Pick<Check, 'condition' | 'countedQty' | 'note'>) {
  await setDoc(doc(collection(db, inventoryPath, item.id, 'checks')), {
    condition: check.condition,
    countedQty: toStored(check.countedQty),
    note: check.note.trim(),
    unitId: checkUnit(session, item),
    checkedBy: session.identity.uid,
    date: serverTimestamp(),
  })
}

/** Other units' equipment that they agreed to lend, which leaders may ask for by name. */
export async function loadLendable(): Promise<Item[]> {
  const snapshot = await getDocs(query(collection(db, inventoryPath), where('lendable', '==', true)))
  return toItems(snapshot.docs).filter((i) => i.active)
}

/** What is held on each day of an item, by reservations and loans. */
export const watchCalendar = (itemId: string, onCalendar: (calendar: Calendar) => void, onError: () => void) =>
  onSnapshot(calendarRef(db, itemId), (s) => onCalendar(s.data()?.days ?? {}), onError)


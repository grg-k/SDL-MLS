export const MEASURES = ['piece', 'box', 'pack', 'kg', 'l', 'm'] as const
export type Measure = (typeof MEASURES)[number]
export const CONDITIONS = ['good', 'damaged', 'needsReplacement'] as const
export type Condition = (typeof CONDITIONS)[number]

/** Reusable equipment comes back; consumables are used up. */
export const KINDS = ['reusable', 'consumable'] as const
export type Kind = (typeof KINDS)[number]
export const ITEM_CONDITIONS = ['good', 'worn', 'needsReplacement'] as const
export type ItemCondition = (typeof ITEM_CONDITIONS)[number]

/** Quantities are stored as whole thousandths, so 0.1 kg + 0.2 kg is exactly 0.3 kg. */
export const SCALE = 1000
export const MAX_QUANTITY = 100000
/** Expiry dates this close are flagged. */
const EXPIRY_WARNING_DAYS = 30

export const isWhole = (measure: Measure) => measure === 'piece' || measure === 'box' || measure === 'pack'
export const toStored = (quantity: number) => Math.round(quantity * SCALE)
export const fromStored = (stored: number) => stored / SCALE

export interface Item {
  id: string
  name: string
  categoryId: string
  /** Owners. None means the group's own stock; several means shared between those units. */
  unitIds: string[]
  /** Set for a patrouille's own equipment, which its CP looks after. */
  subUnitId?: string | null
  kind: Kind
  measure: Measure
  condition: ItemCondition
  /** Set for one valuable object followed on its own: its serial number or marking. */
  code: string
  /** Who looks after it, as written by the leaders. */
  responsible: string
  /** Other units may see it and ask for it. */
  lendable: boolean
  /** Group stock only: the Chef de Groupe approves before anyone takes it. */
  needsApproval: boolean
  /** Everything owned: usable, damaged and out on loan. */
  total: number
  available: number
  damaged: number
  minStock: number
  location: string
  expiryDate: string | null
  active: boolean
  updatedAt: number
}

/** The fields edited in the form. Quantities only change through stock movements. */
export type ItemDetails = Pick<
  Item,
  'name' | 'categoryId' | 'unitIds' | 'subUnitId' | 'kind' | 'measure' | 'condition' | 'code' | 'responsible' | 'lendable' | 'needsApproval' | 'minStock' | 'location' | 'expiryDate' | 'active'
>

/** A unit saying what it needs, whether or not anyone's inventory lists it. */
export interface Need {
  id: string
  /** The listed item asked for, or null for something described in words. */
  itemId: string | null
  what: string
  quantity: number
  measure: Measure
  fromDate: string
  toDate: string
  borrowerUnitId: string
  /** Who is asked. None means every unit. */
  toUnitIds: string[]
  note: string
  createdAt: number
  state: 'open' | 'closed'
}

/** An answer to a need, or equipment taken out; once agreed it stays open until it is back. */
export type LoanState = 'offered' | 'declined' | 'reserved' | 'cancelled' | 'open' | 'partial' | 'closed'

export interface Loan {
  id: string
  needId: string | null
  /** Set when it comes out of a listed inventory, whose figures then follow. */
  itemId: string | null
  name: string
  measure: Measure
  /** Owners of what is lent. None means group stock. */
  lenderUnitIds: string[]
  borrowerUnitId: string
  quantityOut: number
  quantityReturned: number
  quantityLost: number
  createdAt: number
  expectedReturnAt: string | null
  /** First day held in the item's calendar and for how many; zero for unlisted things. */
  startDay: number
  days: number
  state: LoanState
}

/** What a leader can simply record about their own stock. */
export const LOG_TYPES = ['add', 'use', 'damage', 'repair', 'discard', 'missing'] as const
export type LogType = (typeof LOG_TYPES)[number]
export type MoveType = LogType | 'create' | 'checkout' | 'return' | 'lost' | 'details' | 'correct'

/** Equipment is not "used up", and consumables are not repaired. The rules say the same. */
export const logTypes = (kind: Kind): LogType[] => LOG_TYPES.filter((type) => type !== (kind === 'reusable' ? 'use' : 'repair'))

/** The descriptive fields whose changes are kept in the history. */
export interface Snapshot {
  name: string
  unitIds: string[]
  location: string
  active: boolean
  condition: ItemCondition
}
export const TRACKED = ['name', 'unitIds', 'location', 'active', 'condition'] as const

/** One line of history. Names and figures are as they were at that moment. */
export interface Move {
  id: string
  itemId: string
  itemName: string
  type: MoveType
  quantity: number
  deltaDamaged: number
  availableAfter: number
  totalAfter: number
  unitId: string | null
  actorName: string
  note: string
  changes: { before: Snapshot; after: Snapshot } | null
  date: number
}

export interface Check {
  id: string
  condition: Condition
  countedQty: number
  date: number
  note: string
}

export const outstanding = (loan: Loan) => fromStored(toStored(loan.quantityOut) - toStored(loan.quantityReturned) - toStored(loan.quantityLost))
export const isOut = (loan: Loan) => loan.state === 'open' || loan.state === 'partial'
export const isOverdue = (loan: Loan, today: string) => isOut(loan) && loan.expectedReturnAt !== null && loan.expectedReturnAt < today

export const onLoan = (item: Item) => fromStored(toStored(item.total) - toStored(item.available) - toStored(item.damaged))
export const isLow = (item: Item) => item.available < item.minStock

export type Expiry = 'expired' | 'soon' | null

export function expiry(item: Pick<Item, 'expiryDate'>, today: string): Expiry {
  if (!item.expiryDate) return null
  if (item.expiryDate < today) return 'expired'
  const limit = new Date(`${today}T12:00:00Z`)
  limit.setUTCDate(limit.getUTCDate() + EXPIRY_WARNING_DAYS)
  return item.expiryDate <= limit.toISOString().slice(0, 10) ? 'soon' : null
}

export const needsAttention = (item: Item, today: string) =>
  item.active && (isLow(item) || item.damaged > 0 || expiry(item, today) !== null)

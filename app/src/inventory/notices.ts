// What a leader should notice today. Worked out from the data already on screen, so it
// costs nothing to run and needs no server; there is no e-mail or push.
import { expiry, isLow, isOut, outstanding, type Item, type Loan, type Need } from './model'
import { dayNumber } from './calendar'

export type NoticeKind = 'request' | 'offer' | 'overdue' | 'due' | 'collect' | 'reserved' | 'declined' | 'damaged' | 'low' | 'expiry'

export interface Notice {
  key: string
  kind: NoticeKind
  what: string
  /** Units named in the sentence: who asks, who has it. */
  unitId: string | null
  date: string | null
  itemId: string | null
}

export interface Viewer {
  manager: boolean
  /** Units this person leads; empty for a CP, who only gets notes about their unit's items. */
  leads: string[]
  items: (item: Item) => boolean
}

const DAY = 86_400_000

export function notices(viewer: Viewer, items: Item[], needs: Need[], loans: Loan[], today: string, now = Date.now()): Notice[] {
  const { manager, leads } = viewer
  const mine = (ids: string[]) => ids.some((id) => leads.includes(id))
  const borrows = (l: Loan) => manager || leads.includes(l.borrowerUnitId)
  const lends = (l: Loan) => manager || mine(l.lenderUnitIds)
  const list: Notice[] = []
  const add = (kind: NoticeKind, id: string, what: string, unitId: string | null = null, date: string | null = null, itemId: string | null = null) =>
    list.push({ key: `${kind}-${id}`, kind, what, unitId, date, itemId })

  for (const n of needs) {
    if (n.toDate < today || leads.includes(n.borrowerUnitId)) continue
    const answered = loans.some((l) => l.needId === n.id && mine(l.lenderUnitIds))
    const asked = n.itemId
      ? n.toUnitIds.length ? manager || mine(n.toUnitIds) : manager
      : leads.length > 0 && (n.toUnitIds.length === 0 || mine(n.toUnitIds))
    if (asked && !answered) add('request', n.id, n.what, n.borrowerUnitId, n.fromDate, n.itemId)
  }
  for (const l of loans) {
    if (l.state === 'offered' && borrows(l)) add('offer', l.id, l.name, l.lenderUnitIds[0] ?? null, l.expectedReturnAt)
    // Answers are news for a week.
    const fresh = now - l.createdAt < 7 * DAY
    if (l.state === 'declined' && l.needId && leads.includes(l.borrowerUnitId) && fresh) add('declined', l.id, l.name, l.lenderUnitIds[0] ?? null)
    if (l.state === 'reserved' && (borrows(l) || lends(l))) {
      const soon = l.startDay ? l.startDay - dayNumber(today) <= 3 : true
      if (soon) add('collect', l.id, l.name, l.borrowerUnitId, l.expectedReturnAt, l.itemId)
      else if (leads.includes(l.borrowerUnitId) && fresh) add('reserved', l.id, l.name, l.lenderUnitIds[0] ?? null, null, l.itemId)
    }
    if (isOut(l) && outstanding(l) > 0 && l.expectedReturnAt && (borrows(l) || lends(l))) {
      if (l.expectedReturnAt < today) add('overdue', l.id, l.name, l.borrowerUnitId, l.expectedReturnAt, l.itemId)
      else if (dayNumber(l.expectedReturnAt) - dayNumber(today) <= 2) add('due', l.id, l.name, l.borrowerUnitId, l.expectedReturnAt, l.itemId)
    }
  }
  for (const i of items) {
    if (!i.active || !viewer.items(i)) continue
    if (i.damaged > 0) add('damaged', i.id, i.name, null, null, i.id)
    if (isLow(i)) add('low', i.id, i.name, null, null, i.id)
    if (expiry(i, today)) add('expiry', i.id, i.name, null, i.expiryDate, i.id)
  }
  return list
}

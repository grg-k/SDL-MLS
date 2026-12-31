import { describe, expect, it } from 'vitest'
import { dayNumber, firstShortage, lateOut, peak, shift } from '../../src/inventory/calendar'
import type { Item, Loan, Need } from '../../src/inventory/model'
import { notices, type Viewer } from '../../src/inventory/notices'

const today = '2027-03-10'
const viewer: Viewer = { manager: false, leads: ['troupe'], items: (i) => i.unitIds.includes('troupe') }
const loan = (over: Partial<Loan>): Loan => ({
  id: 'l', needId: null, itemId: 'i', name: 'Tente', measure: 'piece', lenderUnitIds: ['clan'], borrowerUnitId: 'troupe',
  quantityOut: 2, quantityReturned: 0, quantityLost: 0, createdAt: 0, expectedReturnAt: '2027-03-20', startDay: dayNumber(today), days: 11,
  state: 'open', ...over,
})
const need: Need = {
  id: 'n', itemId: null, what: 'Corde', quantity: 1, measure: 'piece', fromDate: '2027-03-12', toDate: '2027-03-13',
  borrowerUnitId: 'clan', toUnitIds: [], note: '', createdAt: 0, state: 'open',
}
const kinds = (needs: Need[], loans: Loan[], items: Item[] = []) => notices(viewer, items, needs, loans, today).map((n) => n.kind)

describe('notices', () => {
  it('asks only those concerned, until they answer', () => {
    expect(kinds([need], [])).toEqual(['request'])
    expect(kinds([{ ...need, toUnitIds: ['meute'] }], [])).toEqual([])
    expect(kinds([{ ...need, borrowerUnitId: 'troupe' }], [])).toEqual([])
    expect(kinds([need], [loan({ needId: 'n', lenderUnitIds: ['troupe'], borrowerUnitId: 'clan', state: 'declined' })])).toEqual([])
  })

  it('separates overdue, due soon and to be handed over', () => {
    expect(kinds([], [loan({ expectedReturnAt: '2027-03-09' })])).toEqual(['overdue'])
    expect(kinds([], [loan({ expectedReturnAt: '2027-03-11' })])).toEqual(['due'])
    expect(kinds([], [loan({})])).toEqual([])
    expect(kinds([], [loan({ state: 'reserved' })])).toEqual(['collect'])
    expect(kinds([], [loan({ borrowerUnitId: 'meute', expectedReturnAt: '2027-03-09' })])).toEqual([])
  })
})

describe('calendar', () => {
  it('adds, frees and finds the first day promised beyond what is usable', () => {
    const held = shift(shift({}, 100, 3, 5000), 102, 2, 2000)
    expect(peak(held, 100, 5)).toBe(7000)
    expect(firstShortage(held, 6000, 100)).toBe(102)
    expect(firstShortage(shift(held, 102, 2, -2000), 6000, 100)).toBeNull()
  })
})

describe('late equipment, from the figures', () => {
  const item = { total: 6, available: 4, damaged: 0 }
  it('counts what has left with no booking', () => expect(lateOut(item, {}, 100)).toBe(2))
  it('says nothing while the loan is booked', () => expect(lateOut(item, { '100': 2000 }, 100)).toBe(0))
  it('says nothing for a reservation collected a day early', () => expect(lateOut(item, { '101': 2000 }, 100)).toBe(0))
  it('leaves damaged pieces out', () => expect(lateOut({ total: 6, available: 4, damaged: 2 }, {}, 100)).toBe(0))
})

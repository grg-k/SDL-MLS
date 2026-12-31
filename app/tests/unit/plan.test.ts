import { describe, expect, it } from 'vitest'
import { conflicts, consolidate, shoppingList, totals, type BudgetLine, type Meal, type ProgrammeEntry } from '../../src/activities/plan'
import { NO_FEES } from '../../src/data/registrations'

const entry = (id: string, start: string, end: string, over: Partial<ProgrammeEntry> = {}): ProgrammeEntry => ({
  id, day: 0, start, end, typeId: '', title: id, description: '', leads: '', place: '', equipment: [], documentIds: [], notes: '', ...over,
})
const tarp = (quantity: number) => [{ itemId: 'tarp', what: 'Bâches', quantity }]

describe('programme', () => {
  it('flags overlaps and a leader in two places', () => {
    const found = conflicts([
      entry('a', '09:00', '10:00', { leads: 'Sam, Alex' }),
      entry('b', '09:30', '11:00', { leads: 'alex' }),
      entry('c', '10:00', '11:00', { day: 1, leads: 'Alex' }),
    ])
    expect(found.a).toEqual({ with: ['b'], leads: ['alex'] })
    expect(found.c).toBeUndefined()
    expect(conflicts([entry('a', '09:00', '10:00'), entry('b', '10:00', '11:00')])).toEqual({})
  })

  it('counts reusable equipment at its busiest moment and consumables in total', () => {
    const entries = [
      entry('a', '09:00', '10:00', { equipment: tarp(2) }),
      entry('b', '09:30', '11:00', { equipment: tarp(3) }),
      entry('c', '14:00', '15:00', { equipment: tarp(4) }),
    ]
    expect(consolidate(entries, () => false)).toEqual([{ itemId: 'tarp', what: 'Bâches', quantity: 5 }])
    expect(consolidate(entries, () => true)[0]!.quantity).toBe(9)
  })
})

describe('menu and budget', () => {
  const meal = (id: string, people: number | null): Meal => ({
    id, day: 0, mealType: 'lunch', dish: id, people,
    ingredients: [
      { name: 'Riz', measure: 'kg', perPerson: 0.1, unitCost: 200, currency: 'USD', itemId: null },
      { name: 'Pain', measure: 'piece', perPerson: 1, unitCost: 5000, currency: 'LBP', itemId: null },
    ],
  })

  it('consolidates a shopping list and follows the number registered', () => {
    const [bread, rice] = shoppingList([meal('a', 10), meal('b', null)], 20)
    expect(rice).toMatchObject({ quantity: 3, cost: { USD: 600, LBP: 0 } })
    expect(bread).toMatchObject({ quantity: 30, cost: { USD: 0, LBP: 150000 } })
  })

  it('keeps the two currencies apart and takes fees from registrations', () => {
    const line = (over: Partial<BudgetLine>): BudgetLine => ({
      id: 'x', kind: 'expense', categoryId: '', description: '', currency: 'USD', estimated: 0, actual: null, responsible: '', docUrl: '', ...over,
    })
    const lines = [line({ estimated: 1000, actual: 1200 }), line({ currency: 'LBP', estimated: 90000 }), line({ kind: 'income', estimated: 500, actual: 500 })]
    const fees = [{ ...NO_FEES, dueUsdCents: 2000, paidUsdCents: 1500 }]
    const usd = totals(lines, fees, 300, 'USD')
    expect(usd).toMatchObject({ estimatedExpense: 1300, actualExpense: 1200, expectedIncome: 2500, collectedIncome: 2000, outstanding: 500, plannedBalance: 1200, balance: 800 })
    expect(totals(lines, fees, 0, 'LBP')).toMatchObject({ estimatedExpense: 90000, expectedIncome: 0 })
  })
})

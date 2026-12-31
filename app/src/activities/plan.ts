// The arithmetic behind the planning screens. No database here, so it is easy to test.
import { toStored, fromStored, type Measure } from '../inventory/model'
import type { Currency, Fees } from '../data/registrations'

export interface Need {
  itemId: string | null
  what: string
  quantity: number
}

export interface ProgrammeEntry {
  id: string
  /** 0 is the first day, so that a copy moves with its new dates. */
  day: number
  start: string
  end: string
  typeId: string
  title: string
  description: string
  leads: string
  place: string
  equipment: Need[]
  documentIds: string[]
  notes: string
  /** Set by a leader, never by the clock. */
  status?: '' | 'done' | 'skipped'
}

export interface Ingredient {
  name: string
  measure: Measure
  perPerson: number
  /** Price of one unit of the measure, in minor units of the currency. */
  unitCost: number
  currency: Currency
  itemId: string | null
}

export interface Meal {
  id: string
  day: number
  mealType: string
  dish: string
  /** Null follows the number registered. */
  people: number | null
  ingredients: Ingredient[]
}

export interface BudgetLine {
  id: string
  kind: 'expense' | 'income'
  categoryId: string
  description: string
  currency: Currency
  estimated: number
  actual: number | null
  responsible: string
  docUrl: string
}

export const dayCount = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

export const byTime = (a: ProgrammeEntry, b: ProgrammeEntry) => a.day - b.day || a.start.localeCompare(b.start) || a.end.localeCompare(b.end)
export const overlaps = (a: ProgrammeEntry, b: ProgrammeEntry) => a.day === b.day && a.start < b.end && b.start < a.end

const people = (leads: string) => leads.split(/[,;&]+/).map((s) => s.trim().toLowerCase()).filter(Boolean)

/** For each entry that overlaps another: the titles, and any leader named in both. */
export function conflicts(entries: ProgrammeEntry[]) {
  const found: Record<string, { with: string[]; leads: string[] }> = {}
  for (const a of entries) {
    for (const b of entries) {
      if (a.id === b.id || !overlaps(a, b)) continue
      const c = (found[a.id] ??= { with: [], leads: [] })
      c.with.push(b.title)
      const mine = people(a.leads)
      c.leads.push(...people(b.leads).filter((p) => mine.includes(p) && !c.leads.includes(p)))
    }
  }
  return found
}

export const needKey = (n: { itemId: string | null; what: string }) => n.itemId ?? `~${n.what.trim().toLowerCase()}`

/**
 * What the whole programme needs. Reusable equipment serves several entries, so only the
 * most needed at any one moment counts; consumables add up.
 */
export function consolidate(entries: ProgrammeEntry[], consumable: (itemId: string | null) => boolean): Need[] {
  const all = new Map<string, Need>()
  for (const e of entries) for (const n of e.equipment) all.set(needKey(n), { ...n, quantity: 0 })
  const amount = (e: ProgrammeEntry, key: string) => e.equipment.filter((n) => needKey(n) === key).reduce((s, n) => s + toStored(n.quantity), 0)
  for (const [key, need] of all) {
    const used = entries.filter((e) => amount(e, key) > 0)
    const total = consumable(need.itemId)
      ? used.reduce((s, e) => s + amount(e, key), 0)
      : // The busiest moment is always the start of one of the entries.
        Math.max(...used.map((at) => used.filter((e) => e.day === at.day && e.start <= at.start && at.start < e.end).reduce((s, e) => s + amount(e, key), 0)))
    need.quantity = fromStored(total)
  }
  return [...all.values()]
}

export interface Shopping {
  key: string
  name: string
  measure: Measure
  itemId: string | null
  quantity: number
  /** Estimated, in minor units, one figure per currency. */
  cost: Record<Currency, number>
}

/** Every ingredient of every meal, added together. */
export function shoppingList(meals: Meal[], registered: number): Shopping[] {
  const list = new Map<string, Shopping>()
  for (const meal of meals) {
    const count = meal.people ?? registered
    for (const i of meal.ingredients) {
      const key = `${needKey({ itemId: i.itemId, what: i.name })}|${i.measure}`
      const row = list.get(key) ?? { key, name: i.name, measure: i.measure, itemId: i.itemId, quantity: 0, cost: { USD: 0, LBP: 0 } }
      const quantity = i.perPerson * count
      row.quantity = fromStored(toStored(row.quantity) + toStored(quantity))
      row.cost[i.currency] += Math.round(quantity * i.unitCost)
      list.set(key, row)
    }
  }
  return [...list.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export const foodCost = (meals: Meal[], registered: number, currency: Currency) => shoppingList(meals, registered).reduce((s, r) => s + r.cost[currency], 0)

/**
 * One currency's figures, never mixed with the other. Participant fees come from the
 * registration records and the food estimate from the menu: neither is a stored line.
 */
export function totals(lines: BudgetLine[], fees: Fees[], food: number, currency: Currency) {
  const mine = lines.filter((l) => l.currency === currency)
  const sum = (kind: BudgetLine['kind'], pick: (l: BudgetLine) => number) => mine.filter((l) => l.kind === kind).reduce((s, l) => s + pick(l), 0)
  const due = fees.reduce((s, f) => s + (currency === 'USD' ? f.dueUsdCents : f.dueLbp), 0)
  const paid = fees.reduce((s, f) => s + (currency === 'USD' ? f.paidUsdCents : f.paidLbp), 0)
  const outstanding = fees.reduce((s, f) => s + Math.max(0, currency === 'USD' ? f.dueUsdCents - f.paidUsdCents : f.dueLbp - f.paidLbp), 0)
  const estimatedExpense = sum('expense', (l) => l.estimated) + food
  const actualExpense = sum('expense', (l) => l.actual ?? 0)
  const expectedIncome = sum('income', (l) => l.estimated) + due
  const collectedIncome = sum('income', (l) => l.actual ?? 0) + paid
  return {
    estimatedExpense,
    actualExpense,
    expectedIncome,
    collectedIncome,
    outstanding,
    fees: { due, paid },
    food,
    plannedBalance: expectedIncome - estimatedExpense,
    balance: collectedIncome - actualExpense,
  }
}

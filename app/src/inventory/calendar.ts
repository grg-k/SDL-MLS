// Each listed item has one calendar: day number to quantity held by reservations and
// loans. The rules check every day of a change, which limits how long one may last.

/** The rules check a loan one day at a time, written out up to this many. */
export const MAX_LOAN_DAYS = 21

export type Calendar = Record<string, number>

/** Days since 1970, the calendar's key. */
export const dayNumber = (isoDay: string) => Date.parse(`${isoDay}T00:00:00Z`) / 86_400_000
export const isoDay = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10)

/** How many days from the first to the last, both included. */
export const span = (from: string, to: string) => dayNumber(to) - dayNumber(from) + 1

/** The most held on any one of the days, in stored thousandths. */
export const peak = (calendar: Calendar, start: number, days: number) =>
  Math.max(0, ...Array.from({ length: days }, (_, i) => calendar[String(start + i)] ?? 0))

/** What of an item is promised to nobody on any day from the first to the last. */
export function freeOn(item: { total: number; damaged: number }, calendar: Calendar, from: string, to: string): number {
  const stored = (quantity: number) => Math.round(quantity * 1000)
  const held = peak(calendar, dayNumber(from), span(from, to))
  return Math.max(0, stored(item.total) - stored(item.damaged) - held) / 1000
}

/**
 * How much is out past its return date, from the figures alone, so it also counts other
 * units' loans, which a leader cannot read: what has left, less what is booked. Tomorrow
 * counts too, because a reservation can be collected a day early. It can only say less
 * than the truth (a reservation not yet collected hides as much), never more, except when
 * one is collected early on the day another is still due.
 */
export function lateOut(item: { total: number; available: number; damaged: number }, calendar: Calendar, today: number): number {
  const stored = (quantity: number) => Math.round(quantity * 1000)
  const out = stored(item.total) - stored(item.available) - stored(item.damaged)
  return Math.max(0, out - peak(calendar, today, 2)) / 1000
}

/** The calendar with `delta` more (or less) on each of the days. */
export function shift(calendar: Calendar, start: number, days: number, delta: number): Calendar {
  const next = { ...calendar }
  for (let i = 0; i < days; i++) next[String(start + i)] = (next[String(start + i)] ?? 0) + delta
  return next
}

/** The first day from `today` on which more is promised than is usable: damage or loss after booking. */
export function firstShortage(calendar: Calendar, usable: number, today: number): number | null {
  const short = Object.entries(calendar)
    .map(([day, held]) => [Number(day), held] as const)
    .filter(([day, held]) => day >= today && held > usable)
    .map(([day]) => day)
  return short.length ? Math.min(...short) : null
}

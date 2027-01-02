import { scoutYear } from './model'

export const TERMS = [1, 2, 3] as const
export type Term = (typeof TERMS)[number]

/** Trimestre 1 is September to December, 2 is January to March, 3 is April to August. */
export function termOf(day: string): Term {
  const month = Number(day.slice(5, 7))
  return month >= 9 ? 1 : month <= 3 ? 2 : 3
}

/** The first and last day of a trimestre of the scout year starting in `year`. */
export const termDays = (year: number, term: Term) =>
  term === 1 ? ([`${year}-09-01`, `${year}-12-31`] as const) : term === 2 ? ([`${year + 1}-01-01`, `${year + 1}-03-31`] as const) : ([`${year + 1}-04-01`, `${year + 1}-08-31`] as const)

/** The first Saturday on or after a day. */
export function saturdayFrom(day: string) {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + ((6 - date.getUTCDay() + 7) % 7))
  return date.toISOString().slice(0, 10)
}
/** The Saturday after a day, even when that day is itself a Saturday. */
export const nextSaturday = (day: string) => saturdayFrom(new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10))

/** Whether a day falls in that trimestre of the scout year starting in `year`. */
export const inTerm = (day: string, year: number, term: Term) => day !== '' && scoutYear(day) === year && termOf(day) === term

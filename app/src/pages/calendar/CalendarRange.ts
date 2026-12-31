// The days a calendar view shows.
import { addDays } from '../../activities/plan'
import type { CALENDAR_VIEWS } from '../../config/schema'

export const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7))
export const monthStart = (day: string, shift = 0) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + shift, 1)).toISOString().slice(0, 10)

/** The days on screen for a view and the day it is anchored on. */
export function range(view: (typeof CALENDAR_VIEWS)[number], day: string) {
  if (view === 'week') return { from: mondayOf(day), to: addDays(mondayOf(day), 6) }
  if (view === 'agenda') return { from: day, to: addDays(day, 90) }
  return { from: mondayOf(monthStart(day)), to: addDays(mondayOf(addDays(monthStart(day, 1), -1)), 6) }
}

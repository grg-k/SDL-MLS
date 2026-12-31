// Calendar arithmetic. No database here, so it is easy to test.
import { addDays } from '../activities/plan'
import type { Role } from '../auth/model'

export const REPEATS = ['none', 'weekly', 'biweekly', 'monthly'] as const
export type Repeat = (typeof REPEATS)[number]

/** Who an announcement or an event is for. */
export interface Audience {
  everyone: boolean
  unitIds: string[]
  roles: Role[]
}

export interface CalendarEvent extends Audience {
  id: string
  title: string
  type: string
  /** Local day, YYYY-MM-DD. */
  fromDate: string
  toDate: string
  /** HH:MM, both empty for an all-day event. */
  startTime: string
  endTime: string
  description: string
  place: string
  lead: string
  /** The unit that owns the event; null for one of the Chef de Groupe's. */
  unitId: string | null
  subUnitId: string | null
  repeat: Repeat
  until: string | null
  reminderDays: number | null
  driveUrl: string
  activityId: string | null
  createdBy: string
}

export type Source = 'event' | 'activity' | 'task' | 'loan'

/** One line of the calendar, whatever record it comes from. */
export interface Entry {
  key: string
  source: Source
  title: string
  type: string
  fromDate: string
  toDate: string
  startTime: string
  endTime: string
  place: string
  /** Empty with `everyone` false means only the roles named, or one sous-unité. */
  unitIds: string[]
  everyone: boolean
  roles: Role[]
  to: string | null
  event: CalendarEvent | null
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

/** The first days of each occurrence of an event that touches the range. */
export function occurrences(e: Pick<CalendarEvent, 'fromDate' | 'toDate' | 'repeat' | 'until'>, from: string, to: string): string[] {
  const length = days(e.fromDate, e.toDate)
  const touches = (start: string) => start <= to && addDays(start, length) >= from
  if (e.repeat === 'none') return touches(e.fromDate) ? [e.fromDate] : []
  const last = e.until && e.until < to ? e.until : to
  const found: string[] = []
  const [y, m, d] = e.fromDate.split('-').map(Number) as [number, number, number]
  // Bounded: more than any range the screens ask for.
  for (let i = 0; i < 600; i++) {
    let start: string
    if (e.repeat === 'monthly') {
      const date = new Date(Date.UTC(y, m - 1 + i, d))
      start = date.toISOString().slice(0, 10)
      if (start > last) break
      // A month without this day is skipped, not moved.
      if (date.getUTCDate() !== d) continue
    } else {
      start = addDays(e.fromDate, i * (e.repeat === 'weekly' ? 7 : 14))
      if (start > last) break
    }
    if (touches(start)) found.push(start)
  }
  return found
}

export const eventEntries = (e: CalendarEvent, from: string, to: string): Entry[] =>
  occurrences(e, from, to).map((start) => ({
    key: `event-${e.id}-${start}`,
    source: 'event',
    title: e.title,
    type: e.type,
    fromDate: start,
    toDate: addDays(start, days(e.fromDate, e.toDate)),
    startTime: e.startTime,
    endTime: e.endTime,
    place: e.place,
    unitIds: e.subUnitId && e.unitId ? [e.unitId] : e.unitIds,
    everyone: e.everyone,
    roles: e.roles,
    to: null,
    event: e,
  }))

export const byStart = (a: Entry, b: Entry) =>
  a.fromDate.localeCompare(b.fromDate) || a.startTime.localeCompare(b.startTime) || a.title.localeCompare(b.title)

const clash = (a: Entry, b: Entry) =>
  a.fromDate <= b.toDate &&
  b.fromDate <= a.toDate &&
  // An entry without hours takes the whole day.
  (!a.startTime || !b.startTime || (a.startTime < (b.endTime || '24:00') && b.startTime < (a.endTime || '24:00'))) &&
  (a.everyone || b.everyone || a.unitIds.some((u) => b.unitIds.includes(u)))

/** Keys of entries that overlap another for the same people. A warning only. */
export function clashes(entries: Entry[]): Set<string> {
  // Deadlines and returns are not meetings: nobody has to be in two places.
  const real = entries.filter((e) => e.source === 'activity' || (e.source === 'event' && e.type !== 'deadlines' && e.type !== 'reminders'))
  const found = new Set<string>()
  for (let i = 0; i < real.length; i++) {
    for (let j = i + 1; j < real.length; j++) {
      if (clash(real[i]!, real[j]!)) found.add(real[i]!.key).add(real[j]!.key)
    }
  }
  return found
}

const fold = (s: string) => s.trim().toLowerCase()
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** Another event with the same name, start and people. */
export const isDuplicate = (e: CalendarEvent, others: CalendarEvent[]) =>
  others.some(
    (o) =>
      o.id !== e.id && fold(o.title) === fold(e.title) && o.fromDate === e.fromDate && o.startTime === e.startTime &&
      o.everyone === e.everyone && o.subUnitId === e.subUnitId && same(o.unitIds, e.unitIds) && same(o.roles, e.roles),
  )

/** Events whose reminder is due: from so many days ahead until the day itself. */
export const reminders = (events: CalendarEvent[], today: string): Entry[] =>
  events.flatMap((e) =>
    e.reminderDays === null ? [] : eventEntries(e, today, addDays(today, e.reminderDays)).filter((x) => x.fromDate >= today),
  )

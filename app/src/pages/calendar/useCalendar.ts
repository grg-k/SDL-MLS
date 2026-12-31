import { useEffect, useMemo, useState } from 'react'
import { findType, isLive } from '../../activities/model'
import { useTypes } from '../../activities/useKinds'
import { byStart, eventEntries, type CalendarEvent, type Entry } from '../../calendar/model'
import { useConfig } from '../../config/config'
import { watchActivities, type Activity } from '../../data/activities'
import { watchEvents } from '../../data/calendar'
import { loadRecords, type Task } from '../../data/children'
import { watchLoans } from '../../data/inventory'
import { useI18n } from '../../i18n/i18n'
import { isOut, outstanding, type Loan } from '../../inventory/model'
import { fill } from '../inventory/format'
import type { Active } from '../events/shared'

const NONE: never[] = []

/**
 * Everything that has a date, read from the records that own it: standalone events,
 * activities, task deadlines and equipment returns. Nothing is copied into the calendar.
 */
/** `stamp` changes when records that are read once should be read again. */
export function useCalendarData(session: Active, stamp = 0) {
  const { features } = useConfig()
  const [events, setEvents] = useState<CalendarEvent[] | null>(null)
  const [activities, setActivities] = useState<Activity[] | null>(null)
  const [loans, setLoans] = useState<Loan[]>([])
  const [tasks, setTasks] = useState<(Task & { activity: Activity })[]>([])
  const [failed, setFailed] = useState(false)

  useEffect(() => watchEvents(session, setEvents, () => (setEvents([]), setFailed(true))), [session])
  useEffect(() => {
    if (!features.events) return setActivities([])
    return watchActivities(session, setActivities, () => (setActivities([]), setFailed(true)))
  }, [session, features.events])
  useEffect(() => {
    if (!features.inventory) return
    return watchLoans(session, setLoans, () => {})
  }, [session, features.inventory])

  const live = activities?.filter((a) => isLive(a.state) && !a.archived) ?? []
  const liveIds = live.map((a) => a.id).join()
  useEffect(() => {
    let current = true
    void Promise.all(
      live.map((activity) =>
        loadRecords(activity.id, 'tasks').then(
          (list) => list.map((task) => ({ ...task, activity })),
          () => [],
        ),
      ),
    ).then((lists) => current && setTasks(lists.flat()))
    return () => {
      current = false
    }
  }, [liveIds, stamp])

  return { events: events ?? NONE, activities: activities ?? NONE, loans, tasks, ready: events !== null && activities !== null, failed }
}

export type CalendarData = ReturnType<typeof useCalendarData>

/** The lines of the calendar between two days. */
export function useEntries({ events, activities, tasks, loans }: CalendarData, from: string, to: string): Entry[] {
  const { home } = useConfig()
  const { t } = useI18n()
  const types = useTypes()
  return useMemo(() => {
    const day = (entry: Omit<Entry, 'startTime' | 'endTime' | 'place' | 'event' | 'roles' | 'toDate'>): Entry => ({
      ...entry, toDate: entry.fromDate, startTime: '', endTime: '', place: '', event: null, roles: [],
    })
    const list: Entry[] = events.flatMap((e) => eventEntries(e, from, to))
    for (const a of activities) {
      if (a.state === 'cancelled' || a.archived || a.toDate < from || a.fromDate > to) continue
      const category = findType(types, a.typeId).category
      list.push({
        key: `activity-${a.id}`, source: 'activity', title: a.title, type: home.categories[category] ? category : 'other',
        fromDate: a.fromDate, toDate: a.toDate, startTime: a.startTime ?? '', endTime: a.endTime ?? '', place: a.place,
        unitIds: a.unitId ? [a.unitId] : [], everyone: a.unitId === null, roles: [], to: `/events/${a.id}`, event: null,
      })
    }
    for (const x of tasks) {
      if (x.done || !x.deadline || x.deadline < from || x.deadline > to) continue
      list.push(day({
        key: `task-${x.activity.id}-${x.id}`, source: 'task', title: fill(t('calDeadline'), { what: x.title }), type: 'deadlines', fromDate: x.deadline,
        unitIds: x.activity.unitId ? [x.activity.unitId] : [], everyone: x.activity.unitId === null, to: `/events/${x.activity.id}?tab=tasks`,
      }))
    }
    for (const l of loans) {
      const date = l.expectedReturnAt
      if (!date || date < from || date > to || !(l.state === 'reserved' || (isOut(l) && outstanding(l) > 0))) continue
      list.push(day({
        key: `loan-${l.id}`, source: 'loan', title: fill(t('calReturn'), { what: l.name }), type: 'deadlines', fromDate: date,
        unitIds: [l.borrowerUnitId, ...l.lenderUnitIds], everyone: false, to: '/inventory?tab=borrow',
      }))
    }
    return list.sort(byStart)
  }, [events, activities, tasks, loans, from, to, types, home.categories, t])
}

export function useCalendar(session: Active, from: string, to: string) {
  const data = useCalendarData(session)
  return { ...data, entries: useEntries(data, from, to) }
}

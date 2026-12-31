import { describe, expect, it } from 'vitest'
import { clashes, eventEntries, isDuplicate, occurrences, reminders, type CalendarEvent } from '../../src/calendar/model'
import { defaultConfig, resolveConfig } from '../../src/config/config'
import { ongoing, seasonal, sessionState } from '../../src/home/logic'
import type { Activity } from '../../src/data/activities'

const event = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'a', title: 'Conseil', type: 'councils', fromDate: '2027-01-31', toDate: '2027-01-31', startTime: '18:00', endTime: '20:00',
  description: '', place: '', lead: '', unitId: null, subUnitId: null, everyone: true, unitIds: [], roles: [],
  repeat: 'none', until: null, reminderDays: null, driveUrl: '', activityId: null, createdBy: 'x', ...over,
})

describe('calendar', () => {
  it('repeats weekly until the last day, and skips months without the day', () => {
    expect(occurrences(event({ repeat: 'weekly', until: '2027-02-14' }), '2027-01-01', '2027-12-31')).toEqual(['2027-01-31', '2027-02-07', '2027-02-14'])
    expect(occurrences(event({ repeat: 'monthly' }), '2027-01-01', '2027-05-31')).toEqual(['2027-01-31', '2027-03-31', '2027-05-31'])
  })

  it('includes an event that began before the range and is still running', () => {
    expect(occurrences(event({ fromDate: '2027-01-01', toDate: '2027-01-05' }), '2027-01-04', '2027-01-09')).toEqual(['2027-01-01'])
  })

  it('flags only overlaps of hours for the same people', () => {
    const entries = (e: CalendarEvent) => eventEntries(e, '2027-01-01', '2027-02-28')
    const one = entries(event())
    expect(clashes([...one, ...entries(event({ id: 'b', startTime: '19:00', endTime: '21:00' }))]).size).toBe(2)
    expect(clashes([...one, ...entries(event({ id: 'b', startTime: '20:00', endTime: '21:00' }))]).size).toBe(0)
    const a = entries(event({ everyone: false, unitIds: ['troupe'] }))
    expect(clashes([...a, ...entries(event({ id: 'b', everyone: false, unitIds: ['meute'] }))]).size).toBe(0)
  })

  it('sees the same name, time and people as a duplicate, but not itself', () => {
    expect(isDuplicate(event({ id: 'b', title: ' conseil ' }), [event()])).toBe(true)
    expect(isDuplicate(event(), [event()])).toBe(false)
    expect(isDuplicate(event({ id: 'b', startTime: '10:00' }), [event()])).toBe(false)
  })

  it('reminds from the chosen number of days ahead', () => {
    const e = event({ reminderDays: 3 })
    expect(reminders([e], '2027-01-27')).toHaveLength(0)
    expect(reminders([e], '2027-01-28')).toHaveLength(1)
    expect(reminders([e], '2027-02-01')).toHaveLength(0)
  })
})

describe('homepage', () => {
  it('never takes a past time as a finished session', () => {
    const entry = { start: '10:00', end: '11:00' }
    expect(sessionState(entry, '09:00')).toBe('upcoming')
    expect(sessionState(entry, '10:30')).toBe('current')
    expect(sessionState(entry, '12:00')).toBe('unconfirmed')
    expect(sessionState({ ...entry, status: 'done' }, '09:00')).toBe('done')
  })

  it('opens Field Mode around the hours of a one-day activity, all day for a camp', () => {
    const activity = (over: Partial<Activity>) => ({ state: 'scheduled', archived: false, fromDate: '2027-01-02', toDate: '2027-01-02', ...over }) as Activity
    const meeting = activity({ startTime: '17:00', endTime: '19:00' })
    expect(ongoing([meeting], '2027-01-02', '09:00')).toHaveLength(0)
    expect(ongoing([meeting], '2027-01-02', '16:30')).toHaveLength(1)
    expect(ongoing([activity({ toDate: '2027-01-04', startTime: '17:00', endTime: '19:00' })], '2027-01-03', '09:00')).toHaveLength(1)
    expect(ongoing([activity({ state: 'draft' })], '2027-01-02', '09:00')).toHaveLength(0)
  })

  it('picks a seasonal picture, also across the new year', () => {
    const seasons = [{ from: '12-01', to: '01-15', photo: 'winter' }]
    expect(seasonal(seasons, '2027-01-02', 'usual')).toBe('winter')
    expect(seasonal(seasons, '2027-03-02', 'usual')).toBe('usual')
  })

  it('keeps settings saved before the calendar existed', () => {
    const old = structuredClone(defaultConfig) as any
    delete old.home
    old.navigation.order = old.navigation.order.filter((id: string) => id !== 'calendar')
    delete old.navigation.labels.calendar
    old.brand.siteName.fr = 'Gardé'
    const read = resolveConfig(old)
    expect(read.brand.siteName.fr).toBe('Gardé')
    expect(read.navigation.order).toContain('calendar')
    expect(read.home.calendarView).toBe('month')
  })
})

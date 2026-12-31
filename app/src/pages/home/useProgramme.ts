// The running activity's sessions and meals, read from the activity's own records.
import { byTime, dayCount, type ProgrammeEntry } from '../../activities/plan'
import { today } from '../../attendance/model'
import type { Activity } from '../../data/activities'
import { sessionState } from '../../home/logic'
import type { MessageKey } from '../../i18n/fr'
import { useList } from '../events/useRecords'

export const MEAL_KEYS: Record<string, MessageKey> = { breakfast: 'menBreakfast', lunch: 'menLunch', snack: 'menSnack', dinner: 'menDinner' }
export const MEAL_ORDER = Object.keys(MEAL_KEYS)
/** Meals have no hour of their own: after these times the next one is meant. */
const MEAL_OVER: Record<string, string> = { breakfast: '10:00', lunch: '14:00', snack: '17:30', dinner: '22:00' }

const open = (e: ProgrammeEntry) => e.status !== 'done' && e.status !== 'skipped'

export function useProgramme(activity: Activity, time: string) {
  const { list, failed } = useList(activity.id, 'programme')
  const total = dayCount(activity.fromDate, activity.toDate)
  const day = Math.max(0, dayCount(activity.fromDate, today()) - 1)
  const sessions = (list ?? []).filter((e) => e.day === day).sort(byTime)
  const current = sessions.filter(open).find((e) => sessionState(e, time) === 'current')
  const next = sessions.filter(open).find((e) => e !== current && e.start >= (current?.start ?? time))
  // Nothing left today: the first session of a later day.
  const later = next
    ? undefined
    : (list ?? []).filter((e) => e.day > day && open(e)).sort((a, b) => a.day - b.day || byTime(a, b))[0]
  return { loaded: list !== null, failed, day, total, sessions, current, next: next ?? later }
}

export function useNextMeal(activity: Activity, day: number, time: string) {
  const list = useList(activity.id, 'meals').list ?? []
  const rank = (type: string) => (MEAL_ORDER.includes(type) ? MEAL_ORDER.indexOf(type) : MEAL_ORDER.length)
  return list
    .filter((m) => m.day > day || (m.day === day && time < (MEAL_OVER[m.mealType] ?? '24:00')))
    .sort((a, b) => a.day - b.day || rank(a.mealType) - rank(b.mealType))[0]
}

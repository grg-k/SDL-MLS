// What the homepage works out from records it already has. No database here.
import { findType, isLive, progress, statusOf, type ActivityType } from '../activities/model'
import { addDays } from '../activities/plan'
import type { Sheet } from '../attendance/model'
import type { Activity } from '../data/activities'

/** Activities happening now. One with hours on a single day counts from an hour before to an hour after. */
export function ongoing<T extends Activity>(activities: T[], today: string, time: string): T[] {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  return activities.filter((a) => {
    if (a.archived || statusOf(a, today) !== 'ongoing') return false
    if (a.fromDate !== a.toDate || !a.startTime || !a.endTime) return true
    return minutes(time) >= minutes(a.startTime) - 60 && minutes(time) <= minutes(a.endTime) + 60
  })
}

/** The next camp within two months, otherwise the next activity. */
export function nextImportant(activities: Activity[], types: ActivityType[], today: string): Activity | undefined {
  const coming = activities.filter((a) => !a.archived && isLive(a.state) && a.toDate >= today).sort((a, b) => a.fromDate.localeCompare(b.fromDate))
  return coming.find((a) => a.fromDate <= addDays(today, 60) && findType(types, a.typeId).category === 'camps') ?? coming[0]
}

export const left = (a: Activity) => {
  const { done, total } = progress(a)
  return total - done
}

/** Sheets still in draft, and past meetings of the last month with no sheet at all. */
export function attendanceGaps(activities: Activity[], sheets: Sheet[], types: ActivityType[], today: string, mine: (a: Activity) => boolean) {
  const since = addDays(today, -30)
  return {
    drafts: sheets.filter((s) => s.state === 'draft' && s.date <= today && s.date >= since),
    missing: activities.filter(
      (a) =>
        !a.archived && a.state !== 'cancelled' && a.state !== 'draft' && a.toDate < today && a.toDate >= since && mine(a) &&
        findType(types, a.typeId).category === 'meetings' && !sheets.some((s) => s.activityId === a.id),
    ),
  }
}

/** A session is only done when a leader says so; a past time alone leaves it unconfirmed. */
export function sessionState(e: { start: string; end: string; status?: string }, time: string) {
  if (e.status === 'done') return 'done'
  if (e.status === 'skipped') return 'skipped'
  if (time < e.start) return 'upcoming'
  return time < e.end ? 'current' : 'unconfirmed'
}

/** A header picture for the season, if one covers today. A season may run over the new year. */
export function seasonal(seasons: { from: string; to: string; photo: string }[], today: string, fallback: string) {
  const day = today.slice(5)
  const hit = seasons.find((s) => s.photo && (s.from <= s.to ? day >= s.from && day <= s.to : day >= s.from || day <= s.to))
  return hit?.photo ?? fallback
}

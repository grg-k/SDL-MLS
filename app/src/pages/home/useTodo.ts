import { useEffect, useState } from 'react'
import { useTypes } from '../../activities/useKinds'
import { addDays } from '../../activities/plan'
import { today } from '../../attendance/model'
import { reminders, type CalendarEvent } from '../../calendar/model'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import type { Announcement } from '../../data/announcements'
import { hasAcknowledged } from '../../data/announcements'
import { isManager } from '../../auth/model'
import { loadSheets } from '../../data/attendance'
import { loadMyTasks, publishMe, setTaskDone, type Task } from '../../data/children'
import { loadUnitNames, watchItems, watchNeeds } from '../../data/inventory'
import { attendanceGaps, left } from '../../home/logic'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import type { Item, Loan, Need } from '../../inventory/model'
import { notices, type NoticeKind } from '../../inventory/notices'
import type { Unit } from '../../members/model'
import { ACKNOWLEDGED } from '../AnnouncementCard'
import { preparesActivity, type Active } from '../events/shared'
import { fill } from '../inventory/format'
import { unitNames } from '../inventory/labels'
import { useDay } from '../inventory/LoanPanel'
import { NOTICE_KEYS, viewerOf } from '../inventory/Notices'

export interface Todo {
  key: string
  text: string
  detail?: string
  to: string
  urgent?: boolean
  /** Another unit is waiting for an answer, or an activity is days away: shown above the rest. */
  pressing?: boolean
  done?: () => void
}

const BORROWING: NoticeKind[] = ['request', 'offer', 'collect', 'reserved', 'declined']

/** Everything waiting on this leader, most pressing first. */
export function useTodo(session: Active, data: { activities: Activity[]; events: CalendarEvent[]; loans: Loan[]; announcements: Announcement[] }, stamp = 0): Todo[] {
  const { t } = useI18n()
  const day = useDay()
  const types = useTypes()
  const { features } = useConfig()
  const uid = session.identity.uid
  const now = today()
  const [units, setUnits] = useState<Unit[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [needs, setNeeds] = useState<Need[]>([])
  const [tasks, setTasks] = useState<(Task & { activityId: string })[]>([])
  const [sheets, setSheets] = useState<Awaited<ReturnType<typeof loadSheets>> | null>(null)
  const [unread, setUnread] = useState<Announcement[]>([])

  useEffect(() => {
    if (!features.inventory) return
    loadUnitNames(session).then(setUnits, () => {})
    const stops = [watchItems(session, setItems, () => {}), watchNeeds(session, setNeeds, () => {})]
    return () => stops.forEach((stop) => stop())
  }, [session, features.inventory])

  useEffect(() => {
    if (features.events) {
      // Being in the leaders' list is what lets others give this person a task.
      void publishMe(session).catch(() => {})
      void loadMyTasks(uid).then(setTasks, () => {})
    }
    if (features.attendance) void loadSheets(session, addDays(now, -30)).then(setSheets, () => {})
  }, [session, uid, features.events, features.attendance, now, stamp])

  const [confirmed, setConfirmed] = useState(0)
  useEffect(() => {
    const count = () => setConfirmed((n) => n + 1)
    window.addEventListener(ACKNOWLEDGED, count)
    return () => window.removeEventListener(ACKNOWLEDGED, count)
  }, [])

  const acks = data.announcements.filter((a) => a.needsAck).map((a) => a.id).join()
  useEffect(() => {
    let current = true
    void Promise.all(
      data.announcements.filter((a) => a.needsAck).map((a) => hasAcknowledged(a.id, uid).then((yes) => (yes ? null : a), () => null)),
    ).then((list) => current && setUnread(list.filter((a) => a !== null)))
    return () => {
      current = false
    }
  }, [acks, uid, stamp, confirmed])

  const list: Todo[] = []
  for (const n of features.inventory ? notices(viewerOf(session), items, needs, data.loans, now) : []) {
    list.push({
      key: n.key,
      text: fill(t(NOTICE_KEYS[n.kind] as MessageKey), { what: n.what, who: n.unitId ? unitNames(units, [n.unitId]) : t('invGroupStock'), date: n.date ? day(n.date) : '' }),
      to: BORROWING.includes(n.kind) || !n.itemId ? '/inventory?tab=borrow' : `/inventory/${n.itemId}`,
      urgent: n.kind === 'overdue',
      pressing: n.kind === 'request',
    })
  }
  for (const task of tasks) {
    const late = !!task.deadline && task.deadline < now
    list.push({
      key: `task-${task.activityId}-${task.id}`,
      text: task.title,
      detail: [data.activities.find((a) => a.id === task.activityId)?.title, task.deadline && day(task.deadline), late && t('tskLate')].filter(Boolean).join(' · '),
      to: `/events/${task.activityId}?tab=tasks`,
      urgent: late,
      done: () => void setTaskDone(uid, task.activityId, task.id, true).then(() => setTasks((all) => all.filter((x) => x.id !== task.id))),
    })
  }
  for (const a of unread) list.push({ key: `ack-${a.id}`, text: fill(t('todoAck'), { what: a.title }), to: '/announcements', urgent: a.priority === 'urgent' })
  for (const e of reminders(data.events, now)) {
    list.push({ key: `reminder-${e.key}`, text: fill(t('todoReminder'), { what: e.title }), detail: day(e.fromDate), to: `/calendar?view=week&day=${e.fromDate}` })
  }
  const mine = (a: Activity) => preparesActivity(session, a)
  for (const a of data.activities) {
    if (a.archived || (a.state !== 'draft' && a.state !== 'preparation') || a.fromDate < now || a.fromDate > addDays(now, 21) || !left(a) || !mine(a)) continue
    list.push({ key: `prepare-${a.id}`, text: fill(t('todoPrepare'), { what: a.title }), detail: `${day(a.fromDate)} · ${fill(t('homeToPrepare'), { n: String(left(a)) })}`, to: `/events/${a.id}`, pressing: a.fromDate <= addDays(now, 7) })
  }
  if (features.attendance && sheets) {
    const gaps = attendanceGaps(data.activities, sheets, types, now, mine)
    // The Chef de Groupe reads sheets, so an unfinished one is not theirs to finish.
    for (const s of isManager(session) ? [] : gaps.drafts) list.push({ key: `sheet-${s.id}`, text: fill(t('todoSheet'), { what: s.title }), detail: day(s.date), to: `/attendance/${s.id}` })
    for (const a of gaps.missing) list.push({ key: `missing-${a.id}`, text: fill(t('todoMissing'), { what: a.title }), detail: day(a.toDate), to: `/events/${a.id}?tab=participants` })
  }
  return list.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent))
}

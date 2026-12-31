import { isCp } from '../../auth/model'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { isLive } from '../../activities/model'
import { periodStart, sheetsRate, today, type Sheet } from '../../attendance/model'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import { loadSheets } from '../../data/attendance'
import { countActiveMembers } from '../../data/members'
import { useI18n } from '../../i18n/i18n'
import type { Unit } from '../../members/model'
import { percent } from '../attendance/labels'
import type { Active } from '../events/shared'

/** A strip of a few numbers for the chosen unit. Which ones show is set in /admin. */
export function Figures({ session, units, activities, unitId, pending }: { session: Active; units: Unit[]; activities: Activity[]; unitId: string; pending: number }) {
  const { dashboard, features } = useConfig()
  const { t } = useI18n()
  const [members, setMembers] = useState<number | null>(null)
  const [sheets, setSheets] = useState<Sheet[] | null>(null)
  const cp = isCp(session)
  const shown = dashboard.order.filter(
    (id) =>
      !dashboard.hidden.includes(id) &&
      (id === 'activeMembers' ||
        (features.attendance && (id === 'attendanceRate' || (id === 'attendanceByUnit' && units.length > 1))) ||
        (features.events && !cp && id === 'eventRegistrations')),
  )

  useEffect(() => {
    let current = true
    setMembers(null)
    countActiveMembers(session, unitId).then((n) => current && setMembers(n), () => {})
    return () => {
      current = false
    }
  }, [session, unitId])
  useEffect(() => {
    if (features.attendance) void loadSheets(session, periodStart('month')).then(setSheets, () => {})
  }, [session, features.attendance])

  const mine = sheets?.filter((s) => !unitId || s.unitId === unitId)
  const coming = activities.filter((a) => isLive(a.state) && !a.archived && a.toDate >= today() && a.count > 0)

  const figure = (key: string, to: string, value: ReactNode, label: string, tone = 'text-primary') => (
    <Link key={key} to={to} className="flex flex-1 basis-36 flex-col justify-center px-4 py-3 hover:bg-canvas">
      <span className={`text-2xl font-bold tabular-nums ${tone}`}>{value}</span>
      <span className="text-muted">{label}</span>
    </Link>
  )

  return (
    <section aria-label={t('homeFigures')} className="overflow-hidden rounded-xl border border-line bg-white text-sm">
      <div className="flex flex-wrap">
        {shown.map((id) => {
          if (id === 'activeMembers') return figure(id, '/members', members ?? '…', t('homeMembers'))
          if (id === 'attendanceRate') return figure(id, '/attendance', mine ? percent(sheetsRate(mine)) : '…', `${t('attendanceRate')} · ${t('attMonth')}`, 'text-positive')
          if (id === 'eventRegistrations') return figure(id, '/events', coming.reduce((sum, a) => sum + a.count, 0), t('homeRegistrations'))
          return null
        })}
        {figure('pending', '/dashboard#todo', pending, t('homePending'), pending ? 'text-ink' : 'text-positive')}
      </div>
      {shown.includes('eventRegistrations') && coming.length > 0 && (
        <details className="border-t border-line px-4">
          <summary className="min-h-11 content-center font-semibold text-primary">{t('homeRegistrations')}</summary>
          <ul className="grid gap-x-8 pb-2 sm:grid-cols-2 lg:grid-cols-3">
            {coming.map((a) => (
              <li key={a.id}>
                <Link to={`/events/${a.id}?tab=participants`} className="flex min-h-11 items-center justify-between gap-2 hover:text-primary">
                  <span>{a.title}</span>
                  <strong>
                    {a.count}
                    {a.capacity !== null && ` / ${a.capacity}`}
                  </strong>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {shown.includes('attendanceByUnit') && mine && mine.length > 0 && !unitId && (
        <details className="border-t border-line px-4">
          <summary className="min-h-11 content-center font-semibold text-primary">{t('homeByUnit')}</summary>
          <ul className="grid gap-x-8 gap-y-2 pb-3 sm:grid-cols-2 lg:grid-cols-3">
            {units.map((u) => {
              const value = sheetsRate(mine.filter((s) => s.unitId === u.id))
              return (
                <li key={u.id}>
                  <div className="flex justify-between gap-2">
                    <span>{u.name}</span>
                    <strong>{percent(value)}</strong>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
                    <div className="h-full bg-positive" style={{ width: `${value ?? 0}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </details>
      )}
    </section>
  )
}

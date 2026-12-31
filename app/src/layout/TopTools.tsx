// The parts of the top bar that belong to the operational site: filters and notifications.
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { scoutYear, yearLabel } from '../activities/model'
import { today } from '../attendance/model'
import { useI18n } from '../i18n/i18n'
import { Icon } from './Icon'
import { useOverview } from './Overview'
import { Popover } from './Popover'

/** Screens that can be narrowed to one unit; activities also to one scout year. */
const UNIT_SCREENS = ['/dashboard', '/events', '/calendar', '/members']

/**
 * The unit and scout year selectors. The choice lives in the address, so a filtered screen can
 * be bookmarked and coming back to it shows the same thing.
 */
export function Filters() {
  const overview = useOverview()
  const { pathname } = useLocation()
  const [params, setParams] = useSearchParams()
  const { t } = useI18n()
  if (!overview || !UNIT_SCREENS.includes(pathname)) return null

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  // Activities and the calendar can be narrowed to any unit; elsewhere only to one's own.
  const units = pathname === '/events' || pathname === '/calendar' ? overview.org.units : overview.myUnits
  const thisYear = scoutYear(today())
  const year = Number(params.get('year') ?? thisYear)
  const years = [...new Set([thisYear, year, ...overview.data.activities.map((a) => scoutYear(a.fromDate))])].sort((a, b) => b - a)
  const select = 'min-h-11 min-w-0 rounded-lg border border-line bg-white px-2 text-sm font-semibold text-ink'
  if (units.length < 2 && pathname !== '/events') return null

  return (
    <div className="order-last flex w-full gap-2 pb-2 md:order-none md:w-auto md:pb-0">
      {units.length > 1 && (
        <select aria-label={t('unit')} className={`${select} flex-1 md:max-w-56`} value={params.get('unit') ?? ''} onChange={(e) => set('unit', e.target.value)}>
          <option value="">{t('mbrAllUnits')}</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      )}
      {pathname === '/events' && (
        <select aria-label={t('plnYear')} className={`${select} max-md:flex-1`} value={year} onChange={(e) => set('year', e.target.value)}>
          {years.map((y) => (
            <option key={y} value={y}>
              {yearLabel(y)}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/** What is waiting for this person: the same list as on the homepage. */
export function Notifications({ className }: { className: string }) {
  const overview = useOverview()
  const { t } = useI18n()
  if (!overview) return null
  const { todo } = overview
  return (
    <Popover
      label={`${t('notifications')}${todo.length ? ` (${todo.length})` : ''}`}
      className={`relative ${className}`}
      button={
        <>
          <Icon name="bell" className="size-6" />
          {todo.length > 0 && (
            <span className="absolute top-1 right-0.5 min-w-5 rounded-full bg-accent px-1 text-xs leading-5 font-bold text-on-accent" aria-hidden="true">
              {todo.length > 9 ? '9+' : todo.length}
            </span>
          )}
        </>
      }
    >
      <p className="px-2 py-1 font-bold">{t('notifications')}</p>
      {todo.length === 0 ? (
        <p className="px-2 pb-2 text-muted">{t('notifNone')}</p>
      ) : (
        <ul className="max-h-[60vh] overflow-y-auto">
          {todo.map((x) => (
            <li key={x.key} className="border-t border-line">
              <Link to={x.to} className="block rounded-lg px-2 py-2.5 hover:bg-canvas">
                <span className={x.urgent ? 'font-bold text-negative' : 'font-semibold'}>{x.text}</span>
                {x.detail && <span className="block text-muted">{x.detail}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  )
}

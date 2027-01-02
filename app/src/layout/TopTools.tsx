// The parts of the top bar that belong to the operational site: filters and notifications.
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useCallback, useEffect, useState } from 'react'
import type { Todo } from '../pages/home/useTodo'
import { scoutYear, yearLabel } from '../activities/model'
import { today } from '../attendance/model'
import { dateLocale, useI18n } from '../i18n/i18n'
import { Icon } from './Icon'
import { useOverview } from './Overview'
import { Popover } from './Popover'
import { SwipeRow } from './SwipeRow'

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

/** A notification's identity on this device. Turning urgent makes it new again. */
const seenId = (x: Todo) => `${x.key}${x.urgent ? '!' : ''}${x.pressing ? '+' : ''}`

/** One notification as kept on this device, after what it was about is dealt with too. */
interface Note {
  key: string
  id: string
  text: string
  detail?: string
  to: string
  urgent?: boolean
  at: number
}
const KEPT = 30 * 86_400_000

const stored = <T,>(key: string) => JSON.parse(localStorage.getItem(key) ?? '[]') as T[]

/** A list of ids remembered on this device. */
function useRemembered(key: string) {
  const [ids, setIds] = useState(() => stored<string>(key))
  const add = useCallback(
    (more: string[]) =>
      setIds((old) => {
        const added = more.filter((id) => !old.includes(id))
        if (added.length === 0) return old
        const next = [...old, ...added].slice(-500)
        localStorage.setItem(key, JSON.stringify(next))
        return next
      }),
    [key],
  )
  return [ids, add] as const
}

/** The last month's notifications, newest first: what is waiting now joins what was already noted. */
function useNotes(key: string, todo: Todo[]) {
  const [notes, setNotes] = useState(() => stored<Note>(key))
  useEffect(() => {
    setNotes((old) => {
      const now = Date.now()
      const byKey = new Map(old.filter((n) => now - n.at < KEPT).map((n) => [n.key, n]))
      for (const x of todo) {
        const id = seenId(x)
        const before = byKey.get(x.key)
        byKey.set(x.key, { key: x.key, id, text: x.text, detail: x.detail, to: x.to, urgent: x.urgent, at: before?.id === id ? before.at : now })
      }
      const next = [...byKey.values()].sort((a, b) => b.at - a.at).slice(0, 200)
      if (JSON.stringify(next) === JSON.stringify(old)) return old
      localStorage.setItem(key, JSON.stringify(next))
      return next
    })
  }, [key, todo])
  return notes
}

/** What has been waiting this past month. Opening the bell marks it read; it stays until deleted. */
export function Notifications({ className }: { className: string }) {
  const overview = useOverview()
  const { t } = useI18n()
  const uid = overview?.session.identity.uid ?? '-'
  const [seen, see] = useRemembered(`mls:seen:${uid}`)
  const [gone, remove] = useRemembered(`mls:gone:${uid}`)
  const notes = useNotes(`mls:notes:${uid}`, overview?.todo ?? NONE)
  if (!overview) return null
  const list = notes.filter((n) => !gone.includes(n.id))
  const unread = list.filter((n) => !seen.includes(n.id)).length
  return (
    <Popover
      label={`${t('notifications')}${unread ? ` (${unread})` : ''}`}
      className={`relative ${className}`}
      button={
        <>
          <Icon name="bell" className="size-6" />
          {unread > 0 && (
            <span className="absolute top-1 right-0.5 min-w-5 rounded-full bg-accent px-1 text-xs leading-5 font-bold text-on-accent" aria-hidden="true">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </>
      }
    >
      <NotificationList list={list} seen={seen} more={overview.todo.some((x) => gone.includes(seenId(x)))} see={see} remove={remove} />
    </Popover>
  )
}

const NONE: Todo[] = []

/** The open panel: about five at a time, the rest by scrolling. */
function NotificationList({ list, seen, more, see, remove }: { list: Note[]; seen: string[]; more: boolean; see: (ids: string[]) => void; remove: (ids: string[]) => void }) {
  const { t, language } = useI18n()
  // Those unread when the panel opened keep their mark while it stays open.
  const [fresh] = useState(() => list.filter((n) => !seen.includes(n.id)).map((n) => n.id))
  useEffect(() => see(list.map((n) => n.id)), [list, see])
  return (
    <>
      <div className="flex items-center justify-between gap-2 px-2">
        <p className="py-1 font-bold">{t('notifications')}</p>
        {list.length > 0 && (
          <button type="button" className="text-link" onClick={() => remove(list.map((n) => n.id))}>
            {t('notifClear')}
          </button>
        )}
      </div>
      {list.length === 0 ? (
        <p className="px-2 pb-2 text-muted">{t('notifNone')}</p>
      ) : (
        <ul className="max-h-[min(19.5rem,60vh)] overflow-y-auto overscroll-contain border-t border-line">
          {list.map((n) => (
            <SwipeRow key={n.key} name={n.text} onRemove={() => remove([n.id])} className="flex items-center bg-white">
              <Link to={n.to} className="block min-w-0 flex-1 px-2 py-2 hover:bg-canvas">
                <span className={n.urgent ? 'font-bold text-negative' : 'font-semibold'}>
                  {fresh.includes(n.id) && <span className="mr-2 inline-block size-2 rounded-full bg-primary align-middle" aria-hidden="true" />}
                  {n.text}
                </span>
                <span className="block text-muted">{[new Date(n.at).toLocaleDateString(dateLocale(language), { day: 'numeric', month: 'short' }), n.detail].filter(Boolean).join(' · ')}</span>
              </Link>
              <button type="button" className="pointer-coarse:hidden inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary" aria-label={`${t('actRemove')} : ${n.text}`} onClick={() => remove([n.id])}>
                <Icon name="close" className="size-4" />
              </button>
            </SwipeRow>
          ))}
        </ul>
      )}
      {more && (
        <Link to="/dashboard" className="flex min-h-11 items-center px-2 font-semibold text-primary">
          {t('notifRest')}
        </Link>
      )}
    </>
  )
}

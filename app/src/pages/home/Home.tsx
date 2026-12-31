import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { findType, scoutYear, yearLabel } from '../../activities/model'
import { useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import type { Entry } from '../../calendar/model'
import { useConfig } from '../../config/config'
import { isCp, isManager, leadsUnits } from '../../auth/model'
import { HOME_SECTIONS, type HomeSection } from '../../config/schema'
import { useBrandImage } from '../../config/useBrandImage'
import type { Activity } from '../../data/activities'
import { usePicture } from '../../data/pictures'
import { nextImportant, ongoing, seasonal } from '../../home/logic'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { Icon, type IconName } from '../../layout/Icon'
import { useOverview, type Overview } from '../../layout/Overview'
import { Loading } from '../../layout/States'
import { AnnouncementCard } from '../AnnouncementCard'
import { fill } from '../inventory/format'
import { usePageTitle } from '../Page'
import { NextActivity, OngoingActivity } from './ActivityNow'
import { FieldMode } from './FieldMode'
import { Figures } from './Figures'
import { MiniCalendar } from './MiniCalendar'
import type { Todo } from './useTodo'

export function Home({ title }: { title: string }) {
  const overview = useOverview()
  usePageTitle(title)
  return overview ? <Page overview={overview} title={title} /> : null
}

const clock = () => new Date().toTimeString().slice(0, 5)

function useClock() {
  const [time, setTime] = useState(clock)
  useEffect(() => {
    const timer = setInterval(() => setTime(clock()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return time
}

/** Where each section sits on a wide screen, and when it comes on a phone. */
const PLACE: Record<HomeSection, { side: 'left' | 'right' | 'bottom'; phone: string }> = {
  upcoming: { side: 'left', phone: 'max-lg:order-1' },
  announcements: { side: 'left', phone: 'max-lg:order-5' },
  calendar: { side: 'right', phone: 'max-lg:order-4' },
  todo: { side: 'right', phone: 'max-lg:order-3' },
  figures: { side: 'bottom', phone: 'max-lg:order-6' },
}

function Page({ overview, title }: { overview: Overview; title: string }) {
  const { session, data, announcements, todo, myUnits, name } = overview
  const { features, home } = useConfig()
  const { t } = useI18n()
  const types = useTypes()
  const now = today()
  const time = useClock()
  const [params, setParams] = useSearchParams()
  const { hash } = useLocation()
  const [chosen, setChosen] = useState('')

  useEffect(() => {
    if (hash === '#todo') document.getElementById('todo')?.scrollIntoView()
  }, [hash])

  const manager = isManager(session)
  const role = manager ? 'groupLeader' : session.access!.role
  const unit = params.get('unit') ?? ''
  const inUnit = (a: Activity) => !unit || a.unitId === null || a.unitId === unit
  const visible = (e: Entry) => !unit || e.everyone || e.unitIds.includes(unit)
  const activities = data.activities.filter(inUnit)

  const running = features.events ? ongoing(activities, now, time) : []
  const current = running.find((a) => a.id === chosen) ?? running[0]

  const seasonPhoto = seasonal(home.seasons, now, home.headerPhoto)
  const photo = usePicture((!manager && myUnits.length === 1 && home.unitPhotos[myUnits[0]!.id]) || seasonPhoto || undefined)

  if (current && home.fieldMode.enabled && params.get('field') === '1') {
    return (
      <FieldMode
        key={current.id}
        session={session}
        activity={current}
        choices={running}
        announcements={announcements.filter((a) => a.priority !== 'normal').slice(0, 2)}
        time={time}
        onChoose={setChosen}
        onLeave={() => {
          const next = new URLSearchParams(params)
          next.delete('field')
          setParams(next)
        }}
      />
    )
  }

  const urgentTodo = todo.filter((x) => (x.urgent || x.pressing) && !x.key.startsWith('ack-'))
  // The news leads the page: every urgent one, then as many others as the settings allow.
  const urgentNews = announcements.filter((a) => a.priority === 'urgent')
  const news = home.hidden.includes('announcements') ? urgentNews : [...urgentNews, ...announcements.filter((a) => a.priority !== 'urgent').slice(-home.announcements.shown)]
  news.sort((a, b) => a.publishAt - b.publishAt)
  const feed = news.length > 0 || urgentTodo.length > 0
  // An announcement is confirmed on its own card above, not listed a second time.
  const restTodo = todo.filter((x) => !urgentTodo.includes(x) && !news.some((a) => x.key === `ack-${a.id}`))

  const next = features.events && !current ? nextImportant(activities, types, now) : undefined
  const featured = current ?? next
  const rows = features.events
    ? activities
        .filter((a) => !a.archived && a.state !== 'cancelled' && a.toDate >= now && a !== featured && !running.includes(a))
        .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
        .slice(0, 4)
    : []
  const cp = role === 'subUnitLeader'
  const fresh = data.ready && data.activities.length === 0 && data.events.length === 0 && !cp

  const split = home.layout === 'split'
  // No activity running or coming: a short card stands in, with another section under it.
  const quiet = features.events && data.ready && !featured && rows.length === 0

  const sections: Record<HomeSection, ReactNode> = {
    upcoming: features.events && (
      <section aria-label={t('homeNext')}>
        {!data.ready ? (
          <Loading rows={2} />
        ) : quiet ? (
          <div className="panel">
            <h2 className="section-title">{t('homeNext')}</h2>
            <p className="mt-1 text-muted">{t('homeNoEvents')}</p>
          </div>
        ) : (
          <>
            {current ? (
              <OngoingActivity key={current.id} session={session} activity={current} choices={running} time={time} onChoose={setChosen} />
            ) : (
              next && (
                <>
                  <h2 className="section-title mb-2">{t('homeNext')}</h2>
                  <NextActivity key={next.id} session={session} activity={next} />
                </>
              )
            )}
            {rows.length > 0 && <Rows activities={rows} />}
          </>
        )}
      </section>
    ),
    // Not placed with the others: it always comes first.
    announcements: null,
    calendar: <MiniCalendar data={data} visible={visible} title={t('cfgCalendarSection')} />,
    todo: (restTodo.length > 0 || urgentTodo.length === 0) && <TodoList todo={restTodo} wide={false} />,
    figures: data.ready && !fresh && (
      <Figures session={session} units={myUnits} activities={activities} unitId={unit} pending={todo.length} />
    ),
  }

  // A section saved before it existed takes its usual place at the end.
  const order = [...home.sections, ...HOME_SECTIONS.filter((s) => !home.sections.includes(s))]
  const shown = order.filter((s) => !home.hidden.includes(s) && sections[s])
  // Laid out in rows, so two columns of different lengths never leave a hole.
  // The short card alone would leave a hole beside the calendar: the responsibilities go under it.
  const under = split && quiet && shown.includes('upcoming') && shown.includes('todo') ? 'todo' : undefined
  const left = shown.filter((s) => PLACE[s].side === 'left' && s !== 'figures' && s !== under)
  const right = shown.filter((s) => PLACE[s].side === 'right' && s !== 'figures' && s !== under)
  const cells = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => [left[i], right[i]])
    .flatMap(([l, r]) => [l && { s: l, full: !r }, r && { s: r, full: !l }])
    .filter((c) => !!c)

  return (
    <>
      <header className={`relative mb-6 flex min-h-32 flex-col justify-end overflow-hidden rounded-2xl bg-primary-dark p-5 text-white shadow-lift sm:p-8 ${photo ? 'sm:min-h-60' : 'sm:min-h-40'}`}>
        {photo ? (
          <>
            <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-black/5" />
          </>
        ) : (
          <Fallback />
        )}
        <div className="relative">
          <p className="text-sm font-semibold">{name ? fill(t('homeHelloName'), { name: name.split(' ')[0]! }) : t('homeHello')}</p>
          <h1 className="text-2xl font-bold sm:text-4xl">
            <span className="sr-only">{title} — </span>
            <SiteName />
          </h1>
          <p className="mt-1 text-sm">
            {[yearLabel(scoutYear(now)), manager ? (myUnits.find((u) => u.id === unit)?.name ?? t('wholeGroup')) : myUnits.map((u) => u.name).join(', ')]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </header>

      {data.failed && <p role="alert" className="mb-4 text-sm font-semibold text-negative">{t('genericError')}</p>}

      {/* The news takes half the width; what to do sits beside it. */}
      <div className={feed ? 'lg:grid lg:grid-cols-2 lg:items-start lg:gap-6' : undefined}>
      {feed && (
        <section aria-labelledby="news" className="mb-6">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 id="news" className="flex items-center gap-2 text-lg font-bold">
              <Icon name="megaphone" className="size-6 text-primary" />
              {t('homeNews')}
            </h2>
            <Link to="/announcements" className="text-link">
              {t('annAll')}
              <Icon name="right" className="size-4" />
            </Link>
          </div>
          <div className="space-y-2">
            {/* What waits on this leader is news too, and comes first. */}
            {urgentTodo.map((x) => (
              <Reminder key={x.key} x={x} />
            ))}
            {news.map((a) => (
              <AnnouncementCard key={a.id} a={a} />
            ))}
          </div>
        </section>
      )}
      <div className="min-w-0">
      <QuickActions half={feed} />
      </div>
      </div>

      <div className={`flex flex-col gap-5 lg:gap-6 ${split ? 'lg:grid lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]' : ''}`}>
        {cells.map(({ s, full }) => (
          // The calendar and the responsibilities stretch to the height of their neighbour.
          <div
            key={s}
            className={`min-w-0 ${PLACE[s].phone} ${full ? 'lg:col-span-full' : ''} ${s === 'calendar' || s === 'todo' ? 'lg:[&>section]:h-full' : ''} ${s === 'upcoming' && under ? 'flex flex-col gap-5 lg:gap-6' : ''}`}
          >
            {sections[s]}
            {s === 'upcoming' && under && <div className="min-w-0 flex-1 [&>section]:h-full">{sections[under]}</div>}
          </div>
        ))}
        {shown.includes('figures') && <div className="max-lg:order-6 lg:col-span-full">{sections.figures}</div>}
      </div>
    </>
  )
}

function SiteName() {
  const { brand } = useConfig()
  const { language } = useI18n()
  return <>{brand.siteName[language]}</>
}

/** With no photograph chosen: the brand colour and the emblem. */
function Fallback() {
  const crest = useBrandImage('crest')
  return (
    <div aria-hidden="true">
      {crest.src && <img src={crest.src} alt="" className="absolute top-1/2 right-4 h-28 -translate-y-1/2 rounded-lg bg-white p-2 opacity-90 max-sm:hidden sm:right-8 sm:h-32" />}
    </div>
  )
}

/** The activities after the featured one, one line each. */
function Rows({ activities }: { activities: Activity[] }) {
  const types = useTypes()
  const { language, t } = useI18n()
  const config = useConfig()
  const { home } = config
  const format = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale(language), options)
  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">{t('homeLater')}</h3>
        <Link to="/events" className="text-link">
          {config.navigation.labels.events[language]}
          <Icon name="right" className="size-4" />
        </Link>
      </div>
      <ul className="overflow-hidden rounded-xl border border-line bg-white text-sm">
        {activities.map((a) => {
          const type = findType(types, a.typeId)
          return (
            <li key={a.id} className="border-t border-line first:border-t-0">
              <Link to={`/events/${a.id}`} className="flex min-h-14 items-center gap-3 px-3 py-2 hover:bg-canvas">
                <span className="w-11 shrink-0 text-center leading-tight">
                  <span className="block text-lg font-bold tabular-nums">{Number(a.fromDate.slice(8))}</span>
                  <span className="block text-xs text-muted uppercase">{format(a.fromDate, { month: 'short' })}</span>
                </span>
                <span className="w-1 shrink-0 self-stretch rounded-full" style={{ background: home.categories[type.category]?.color ?? '#475569' }} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{a.title}</span>
                  <span className="block text-xs text-muted">{[type.label[language], a.startTime, a.place].filter(Boolean).join(' · ')}</span>
                </span>
                <Icon name="right" className="size-4 text-muted" />
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Something to deal with, laid out like an announcement. */
function Reminder({ x }: { x: Todo }) {
  const { t } = useI18n()
  return (
    <article className={`flex items-center rounded-lg border border-l-4 border-line bg-white text-sm ${x.urgent ? 'border-l-negative' : 'border-l-accent'}`}>
      {x.done && <input type="checkbox" className="ml-3 size-5 shrink-0" aria-label={`${t('todoDone')} : ${x.text}`} onChange={x.done} />}
      <Link to={x.to} className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-3 py-2 hover:bg-canvas">
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-negative-soft text-negative">
          <Icon name="alert" />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block">{t('urgentTitle')}</strong>
          <span className="block break-words">{x.text}</span>
          {x.detail && <span className="block text-muted">{x.detail}</span>}
        </span>
      </Link>
    </article>
  )
}

function TodoRow({ x, className = '' }: { x: Todo; className?: string }) {
  const { t } = useI18n()
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {x.done ? (
        <input type="checkbox" className="size-5 shrink-0" aria-label={`${t('todoDone')} : ${x.text}`} onChange={x.done} />
      ) : (
        <span className={`size-2 shrink-0 rounded-full ${x.urgent ? 'bg-negative' : 'bg-accent'}`} aria-hidden="true" />
      )}
      <Link to={x.to} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-2 py-2 hover:text-primary">
        <span className="min-w-0 text-sm">
          <span className={`block font-semibold ${x.urgent ? 'text-negative' : ''}`}>{x.text}</span>
          {x.detail && <span className="block text-muted">{x.detail}</span>}
        </span>
        <Icon name="right" className="size-4 text-muted" />
      </Link>
    </div>
  )
}

function TodoList({ todo, wide }: { todo: Todo[]; wide: boolean }) {
  const { t } = useI18n()
  const [all, setAll] = useState(false)
  return (
    <section id="todo" className="panel scroll-mt-20">
      <h2 className="section-title">{t('homeTodo')}</h2>
      {todo.length === 0 && (
        <p className="mt-1 flex items-center gap-2 text-positive">
          <Icon name="check" />
          {t('homeAllDone')}
        </p>
      )}
      <ul className={wide ? 'lg:grid lg:grid-cols-2 lg:gap-x-6' : undefined}>
        {todo.slice(0, all ? undefined : 5).map((x) => (
          <li key={x.key} className="border-t border-line first:border-t-0">
            <TodoRow x={x} />
          </li>
        ))}
      </ul>
      {todo.length > 5 && (
        <button type="button" className="text-link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? t('homeShowLess') : fill(t('homeShowAll'), { n: String(todo.length) })}
        </button>
      )}
    </section>
  )
}

function QuickActions({ half }: { half: boolean }) {
  const overview = useOverview()!
  const { features, home } = useConfig()
  const { t } = useI18n()
  const cp = isCp(overview.session)
  const manager = isManager(overview.session)
  const writes = manager || leadsUnits(overview.session)
  // Only a Troupe's patrouilles have camps and days of their own.
  const plans = !cp || overview.myUnits.some((u) => u.type === 'Troupe')
  const actions: { to: string; label: string; icon: IconName; tone: string; show: boolean }[] = [
    { to: '/events?new=1', label: t('homeAddActivity'), icon: 'flag', tone: 'bg-primary text-on-primary', show: features.events && plans },
    { to: '/attendance?new=1', label: t('homeAddAttendance'), icon: 'check', tone: 'bg-positive text-white', show: features.attendance && !manager },
    { to: '/inventory?log=1', label: t('homeAddUse'), icon: 'box', tone: 'bg-accent text-on-accent', show: features.inventory && !cp },
    { to: '/calendar?new=1', label: t('homeAddEvent'), icon: 'calendar', tone: 'bg-negative text-white', show: !cp || home.subUnitEvents },
    { to: '/announcements?new=1', label: t('homeAddAnnouncement'), icon: 'megaphone', tone: 'bg-primary-dark text-white', show: writes },
  ]
  const shown = actions.filter((a) => a.show)
  if (shown.length === 0) return null
  return (
    <section aria-labelledby="quick" className="mb-6">
      <h2 id="quick" className="section-title mb-3">{t('homeAsk')}</h2>
      <ul className={`grid grid-cols-2 gap-3 ${half ? '' : 'lg:grid-cols-4'}`}>
        {shown.map((a, i) => (
          <li key={a.to} className="screen-in" style={{ animationDelay: `${i * 60}ms` }}>
            <Link
              to={a.to}
              className={`group flex h-full flex-col items-start gap-3 rounded-xl border-2 border-transparent bg-white p-4 shadow-card transition-[border-color,box-shadow,translate,scale] duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-lift active:scale-[0.98] ${half ? '' : 'sm:flex-row sm:items-center'}`}
            >
              <span className={`inline-flex size-12 shrink-0 items-center justify-center rounded-full ${a.tone}`}>
                <Icon name={a.icon} className="size-6" />
              </span>
              <span className="min-w-0 text-base leading-tight font-bold">{a.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { addDays } from '../../activities/plan'
import { isDriveUrl } from '../../activities/model'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isCp, isManager, leadsUnits } from '../../auth/model'
import { clashes, type CalendarEvent, type Entry } from '../../calendar/model'
import { useConfig } from '../../config/config'
import { CALENDAR_VIEWS } from '../../config/schema'
import { newEventId, removeEvent, saveEvent } from '../../data/calendar'
import { loadOrg } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import type { Org } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction, useDay } from '../inventory/LoanPanel'
import { card, PageTitle } from '../Page'
import type { Active } from '../events/shared'
import { monthStart, range } from './CalendarRange'
import { EventForm } from './EventForm'
import { useCalendar } from './useCalendar'
import { Loading } from '../../layout/States'
import { confirmDelete } from '../../layout/toast'

const VIEW_KEYS: Record<(typeof CALENDAR_VIEWS)[number], MessageKey> = { month: 'calMonth', week: 'calWeek', agenda: 'calAgenda' }

/** Display only: firestore.rules enforce the same limits. */
function mayEdit(session: Active, e: CalendarEvent, subUnitEvents: boolean) {
  if (isManager(session)) return e.unitId === null
  const a = session.access!
  if (e.everyone || e.roles.length || !e.unitId || !a.unitIds.includes(e.unitId)) return false
  if (leadsUnits(session)) return e.unitIds.every((u) => u === e.unitId)
  return subUnitEvents && !!e.subUnitId && a.subUnitIds.includes(e.subUnitId) && e.unitIds.length === 0
}

export function blankEvent(session: Active, org: Org, day: string): CalendarEvent {
  const manager = isManager(session)
  const cp = isCp(session)
  const unitId = manager ? null : (session.access!.unitIds[0] ?? null)
  return {
    id: newEventId(), title: '', type: 'other', fromDate: day, toDate: day, startTime: '', endTime: '', description: '', place: '', lead: '',
    unitId, subUnitId: cp ? (org.subUnits.find((s) => session.access!.subUnitIds.includes(s.id))?.id ?? session.access!.subUnitIds[0] ?? null) : null,
    everyone: manager, unitIds: manager || cp ? [] : [unitId!], roles: [],
    repeat: 'none', until: null, reminderDays: null, driveUrl: '', activityId: null, createdBy: '',
  }
}

export function CalendarPage({ title }: { title: string }) {
  const { session } = useAuth()
  if (session.status !== 'active') return null
  return <Board session={session} title={title} />
}

function Board({ session, title }: { session: Active; title: string }) {
  const { language, t } = useI18n()
  const { home } = useConfig()
  const day = useDay()
  const [params, setParams] = useSearchParams()
  const view = CALENDAR_VIEWS.find((v) => v === params.get('view')) ?? home.calendarView
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('day') ?? '') ? params.get('day')! : today()
  const { from, to } = range(view, anchor)
  const { entries, events, activities, ready, failed } = useCalendar(session, from, to)
  const [org, setOrg] = useState<Org>({ units: [], subUnits: [] })
  const [editing, setEditing] = useState<CalendarEvent | null>(null)
  const [open, setOpen] = useState<Entry | null>(null)
  const { busy, error, run } = useAction()

  useEffect(() => void loadOrg(session).then(setOrg, () => {}), [session])

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    setParams(next, { replace: true })
  }
  const mayCreate = !isCp(session) || home.subUnitEvents
  // Opened from "+ Ajouter" on the homepage.
  useEffect(() => {
    if (params.get('new') !== '1' || !mayCreate) return
    setEditing(blankEvent(session, org, today()))
    set({ new: '' })
  }, [params, org])

  const unit = params.get('unit') ?? ''
  const type = params.get('type') ?? ''
  const audience = params.get('audience') ?? ''
  const shown = entries.filter(
    (e) =>
      (!unit || e.everyone || e.unitIds.includes(unit)) &&
      (!type || e.type === type) &&
      (!audience || (audience === 'group' ? e.everyone : (e.roles as string[]).includes(audience))),
  )
  const overlapping = clashes(shown)

  const format = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale(language), options)
  const step = (n: number) => set({ day: view === 'week' ? addDays(anchor, 7 * n) : view === 'agenda' ? addDays(anchor, 30 * n) : monthStart(anchor, n) })
  const heading =
    view === 'month'
      ? format(monthStart(anchor), { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${format(from, { day: 'numeric', month: 'short' })} – ${format(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : format(from, { day: 'numeric', month: 'long', year: 'numeric' })

  const chip = (e: Entry, d: string) => {
    const color = home.categories[e.type]?.color ?? '#475569'
    return (
      <button
        key={e.key}
        type="button"
        className="mt-1 block w-full rounded border-l-4 px-1.5 py-1 text-left text-xs font-semibold max-sm:min-h-11 max-sm:text-sm"
        style={{ borderColor: color, background: `color-mix(in srgb, ${color} 10%, white)` }}
        onClick={() => setOpen(e)}
      >
        {e.startTime && e.fromDate === d && <span className="mr-1 tabular-nums">{e.startTime}</span>}
        {e.title}
        {overlapping.has(e.key) && (
          <span className="ml-1 text-negative" title={t('calOverlapMark')}>
            ●<span className="sr-only">{t('calOverlapMark')}</span>
          </span>
        )}
      </button>
    )
  }

  const days: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const on = (d: string) => shown.filter((e) => e.fromDate <= d && d <= e.toDate)
  // The list shows each entry once, on the first day of it in view.
  const listed = days.map((d) => ({ d, items: shown.filter((e) => (e.fromDate < from ? from : e.fromDate) === d) })).filter((x) => x.items.length)
  // The month's own entries: the grid also shows a few days of the months around it.
  const month = anchor.slice(0, 7)
  const inMonth = listed
    .map(({ d, items }) => ({ d, items: items.filter((e) => e.fromDate.slice(0, 7) <= month && e.toDate.slice(0, 7) >= month) }))
    .filter((x) => x.items.length)

  const details = open && (
    <section ref={(n) => n?.scrollIntoView?.({ block: 'nearest' })} className={`${card} scroll-mt-20`} aria-label={open.title}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">{open.title}</h2>
          <p className="text-muted">
            {[home.categories[open.type]?.label[language], open.fromDate === open.toDate ? day(open.fromDate) : `${day(open.fromDate)} – ${day(open.toDate)}`, open.startTime && `${open.startTime}–${open.endTime}`, open.place, open.event?.lead]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <button type="button" className={buttonSecondary} onClick={() => setOpen(null)}>
          {t('calClose')}
        </button>
      </div>
      {open.event?.description && <p className="mt-2 whitespace-pre-line">{open.event.description}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {open.to && (
          <Link to={open.to} className="inline-flex min-h-11 items-center font-semibold text-primary">
            {t('open')} →
          </Link>
        )}
        {open.event?.activityId && (
          <Link to={`/events/${open.event.activityId}`} className="inline-flex min-h-11 items-center font-semibold text-primary">
            {t('calLinkedActivity')} →
          </Link>
        )}
        {open.event && isDriveUrl(open.event.driveUrl) && (
          <a href={open.event.driveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
            {t('wsDocuments')}
          </a>
        )}
        {open.event && mayEdit(session, open.event, home.subUnitEvents) && (
          <>
            <button type="button" className={buttonSecondary} onClick={() => { setEditing(open.event); setOpen(null) }}>
              {t('edit')}
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busy}
              onClick={() => {
                const event = open.event!
                const remove = () => removeEvent(event.id)
                // Only its author can write an event anew, so only they are offered to undo.
                if (event.createdBy === session.identity.uid) {
                  confirmDelete(event.title, run, () => remove().then(() => setOpen(null)), () => saveEvent(session.identity.uid, event))
                } else confirmDelete(event.title, run, () => remove().then(() => setOpen(null)))
              }}
            >
              {t('actRemove')}
            </button>
          </>
        )}
      </div>
      <Refusal error={error} />
    </section>
  )

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageTitle title={title} />
        {mayCreate && !editing && (
          <button type="button" className={buttonPrimary} onClick={() => { setOpen(null); setEditing(blankEvent(session, org, today())) }}>
            + {t('calNewEvent')}
          </button>
        )}
      </div>
      {editing && <EventForm key={editing.id} session={session} org={org} initial={editing} events={events} entries={entries} activities={activities} onDone={() => setEditing(null)} />}
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={buttonSecondary} aria-label={t('calPrevious')} onClick={() => step(-1)}>
          ←
        </button>
        <button type="button" className={buttonSecondary} onClick={() => set({ day: '' })}>
          {t('calToday')}
        </button>
        <button type="button" className={buttonSecondary} aria-label={t('calNext')} onClick={() => step(1)}>
          →
        </button>
        <h2 className="min-w-40 flex-1 text-lg font-bold first-letter:uppercase max-sm:order-first max-sm:basis-full">{heading}</h2>
        <div className="flex rounded-lg border border-line bg-white p-1 max-sm:basis-full">
          {CALENDAR_VIEWS.map((v) => (
            <button key={v} type="button" aria-pressed={view === v} className={`min-h-9 rounded-md px-3 text-sm font-semibold max-sm:min-h-11 max-sm:flex-1 ${view === v ? 'bg-primary text-on-primary' : 'text-muted hover:text-ink'}`} onClick={() => set({ view: v })}>
              {t(VIEW_KEYS[v])}
            </button>
          ))}
        </div>
      </div>
      <details className="mb-3 text-sm" open={!!(type || audience)}>
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">{t('calFilters')}</summary>
        <div className="flex flex-wrap gap-3">
          <label>
            {t('calEventType')}
            <select className={field} value={type} onChange={(e) => set({ type: e.target.value })}>
              <option value="">{t('calAllTypes')}</option>
              {Object.entries(home.categories).map(([id, c]) => (
                <option key={id} value={id}>
                  {c.label[language]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('calAudience')}
            <select className={field} value={audience} onChange={(e) => set({ audience: e.target.value })}>
              <option value="">{t('calAllAudiences')}</option>
              <option value="group">{t('wholeGroup')}</option>
              <option value="unitLeader">{t('unitLeader')}</option>
              <option value="assistantUnitLeader">{t('assistantUnitLeader')}</option>
              <option value="subUnitLeader">{t('subUnitLeader')}</option>
            </select>
          </label>
        </div>
      </details>
      {details}
      {failed && <p role="alert" className="mb-3 font-semibold text-negative">{t('genericError')}</p>}
      {!ready && <Loading />}
      {view === 'month' && (
        <>
          {/* The whole month at every width; a phone shows dots in the days and the names underneath. */}
          <ol className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line">
            {days.slice(0, 7).map((d) => (
              <li key={`head-${d}`} className="bg-white py-1 text-center text-xs font-semibold text-muted uppercase" aria-hidden="true">
                {format(d, { weekday: 'narrow' })}
              </li>
            ))}
            {days.map((d) => {
              const items = on(d)
              const outside = d.slice(0, 7) !== anchor.slice(0, 7)
              return (
                <li key={d} className="min-h-12 min-w-0 bg-white p-0.5 max-sm:text-center sm:min-h-24 sm:p-1.5">
                  <span className={`text-xs max-sm:text-sm ${d === today() ? 'rounded-full bg-primary px-1.5 py-0.5 font-bold text-on-primary' : outside ? 'text-muted/50' : 'text-muted'}`}>
                    {Number(d.slice(8))}
                  </span>
                  <span className="mt-1 flex justify-center gap-0.5 sm:hidden">
                    {items.slice(0, 3).map((e) => (
                      <span key={e.key} className="size-1.5 rounded-full" style={{ background: home.categories[e.type]?.color ?? '#475569' }} />
                    ))}
                  </span>
                  <div className="max-sm:hidden">{items.map((e) => chip(e, d))}</div>
                </li>
              )
            })}
          </ol>
          <ol className={`${card} mt-3 sm:hidden`}>
            {inMonth.map(({ d, items }) => (
              <li key={d} className="border-t border-line py-2 first:border-t-0">
                <span className="text-muted first-letter:uppercase">{format(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
                {items.map((e) => chip(e, d))}
              </li>
            ))}
            {ready && inMonth.length === 0 && <li className="text-muted">{t('calNothing')}</li>}
          </ol>
        </>
      )}
      {view !== 'month' && (
        <ol className={card}>
          {(view === 'week' ? days.map((d) => ({ d, items: on(d) })) : listed).map(({ d, items }) => (
            <li key={d} className="grid gap-x-4 border-t border-line py-2 first:border-t-0 sm:grid-cols-[10rem_1fr]">
              <span className={`first-letter:uppercase ${d === today() ? 'font-bold text-primary' : 'text-muted'}`}>{format(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              <div>{items.length ? items.map((e) => chip(e, d)) : <span className="text-muted">—</span>}</div>
            </li>
          ))}
          {view === 'agenda' && ready && listed.length === 0 && <li className="text-muted">{t('calNothing')}</li>}
        </ol>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {Object.entries(home.categories).map(([id, c]) => (
          <li key={id} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: c.color }} aria-hidden="true" />
            {c.label[language]}
          </li>
        ))}
      </ul>
    </>
  )
}

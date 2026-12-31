import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays } from '../../activities/plan'
import { today } from '../../attendance/model'
import type { Entry } from '../../calendar/model'
import { useConfig } from '../../config/config'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { Icon } from '../../layout/Icon'
import { monthStart, range } from '../calendar/CalendarRange'
import { useEntries, type CalendarData } from '../calendar/useCalendar'

/** The month at a glance with all its events listed. */
export function MiniCalendar({ data, visible, title }: {
  data: CalendarData
  visible: (e: Entry) => boolean
  title: string
}) {
  const { language, t } = useI18n()
  const { home } = useConfig()
  const now = today()
  const [anchor, setAnchor] = useState(now)
  const [picked, setPicked] = useState('')
  const { from, to } = range('month', anchor)
  const entries = useEntries(data, from, to).filter(visible)
  const format = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00:00`).toLocaleDateString(dateLocale(language), options)
  const color = (e: Entry) => home.categories[e.type]?.color ?? '#475569'
  const on = (d: string) => entries.filter((e) => e.fromDate <= d && d <= e.toDate)

  const days: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  const step = (n: number) => {
    setPicked('')
    setAnchor(monthStart(anchor, n))
  }
  // The grid also shows the days around the month; the list keeps to the month itself.
  const month = anchor.slice(0, 7)
  const list = picked ? on(picked) : entries.filter((e) => e.fromDate.slice(0, 7) <= month && e.toDate.slice(0, 7) >= month)
  const arrow = 'inline-flex size-11 items-center justify-center rounded-lg text-primary hover:bg-primary-soft'

  return (
    <section className="panel" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h2 className="section-title">{title}</h2>
        <Link to="/calendar" className="text-link">
          {t('homeSeeCalendar')}
          <Icon name="right" className="size-4" />
        </Link>
      </div>
      <div className="flex items-center justify-between">
        <button type="button" className={arrow} aria-label={t('calPrevious')} onClick={() => step(-1)}>
          <Icon name="left" />
        </button>
        <p className="font-bold first-letter:uppercase">{format(anchor, { month: 'long', year: 'numeric' })}</p>
        <button type="button" className={arrow} aria-label={t('calNext')} onClick={() => step(1)}>
          <Icon name="right" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {days.slice(0, 7).map((d) => (
          <span key={d} className="pb-1 text-xs font-semibold text-muted uppercase" aria-hidden="true">
            {format(d, { weekday: 'narrow' })}
          </span>
        ))}
        {days.map((d) => {
          const items = on(d)
          const outside = d.slice(0, 7) !== anchor.slice(0, 7)
          return (
            <button
              key={d}
              type="button"
              aria-pressed={picked === d}
              aria-label={[format(d, { day: 'numeric', month: 'long' }), ...items.map((e) => e.title)].join(', ')}
              className={`flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-lg hover:bg-canvas ${picked === d ? 'bg-primary-soft ring-1 ring-primary' : ''}`}
              onClick={() => setPicked(picked === d ? '' : d)}
            >
              <span className={`inline-flex size-7 items-center justify-center rounded-full tabular-nums ${d === now ? 'bg-primary font-bold text-on-primary' : outside ? 'text-muted/50' : ''}`}>
                {Number(d.slice(8))}
              </span>
              <span className="flex h-1.5 gap-0.5" aria-hidden="true">
                {items.slice(0, 3).map((e) => (
                  <span key={e.key} className="size-1.5 rounded-full" style={{ background: color(e) }} />
                ))}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-2 border-t border-line pt-2">
        <h3 className="font-bold first-letter:uppercase">{picked ? format(picked, { weekday: 'long', day: 'numeric', month: 'long' }) : t('homeMonthEvents')}</h3>
        {list.length === 0 && <p className="py-1 text-muted">{t('homeNoEvents')}</p>}
        <ul>
          {list.map((e) => (
            <li key={e.key}>
              <Link to={e.to ?? `/calendar?view=week&day=${e.fromDate}`} className="flex min-h-12 items-center gap-3 rounded-lg py-1 hover:bg-canvas">
                <span className="w-11 shrink-0 text-center leading-tight">
                  <span className="block text-lg font-bold tabular-nums">{Number(e.fromDate.slice(8))}</span>
                  <span className="block text-xs text-muted uppercase">{format(e.fromDate, { month: 'short' })}</span>
                </span>
                <span className="w-1 shrink-0 self-stretch rounded-full" style={{ background: color(e) }} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block font-semibold">{e.title}</span>
                  <span className="block text-xs text-muted">{[home.categories[e.type]?.label[language], e.startTime, e.place].filter(Boolean).join(' · ')}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

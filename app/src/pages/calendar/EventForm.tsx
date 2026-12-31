import { useState } from 'react'
import { isCp, isManager } from '../../auth/model'
import { clashes, eventEntries, isDuplicate, REPEATS, type CalendarEvent, type Entry, type Repeat } from '../../calendar/model'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import { saveEvent } from '../../data/calendar'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import type { Org } from '../../members/model'
import { isDriveUrl } from '../../activities/model'
import { field } from '../AuthScreen'
import { RecordForm } from '../events/fields'
import type { Active } from '../events/shared'
import { fill } from '../inventory/format'
import { useAction } from '../inventory/LoanPanel'
import { AudiencePicker, nobody } from './Audience'

const REPEAT_KEYS: Record<Repeat, MessageKey> = { none: 'calRepeatNone', weekly: 'calRepeatWeekly', biweekly: 'calRepeatBiweekly', monthly: 'calRepeatMonthly' }

export function EventForm({ session, org, initial, events, entries, activities, onDone }: {
  session: Active
  org: Org
  initial: CalendarEvent
  events: CalendarEvent[]
  entries: Entry[]
  activities: Activity[]
  onDone: () => void
}) {
  const { language, t } = useI18n()
  const { home } = useConfig()
  const [e, setEvent] = useState(initial)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const { busy, error, run } = useAction()
  const manager = isManager(session)
  const cp = isCp(session)
  const set = (part: Partial<CalendarEvent>) => {
    setProblem(null)
    setEvent((x) => ({ ...x, ...part }))
  }
  const allDay = !e.startTime && !e.endTime
  const units = org.units.filter((u) => u.active)

  const overlapping = () => {
    const mine = eventEntries(e, e.fromDate, e.toDate)
    const all = [...mine, ...entries.filter((x) => x.event?.id !== e.id)]
    const found = clashes(all)
    if (!mine.some((m) => found.has(m.key))) return []
    return all.filter((x) => !mine.includes(x) && found.has(x.key) && mine.some((m) => clashes([m, x]).size)).map((x) => x.title)
  }
  const overlap = e.title && e.fromDate && e.toDate >= e.fromDate ? [...new Set(overlapping())].slice(0, 4) : []

  const save = async () => {
    const bad = e.toDate < e.fromDate || (!allDay && (!e.startTime || !e.endTime || (e.toDate === e.fromDate && e.endTime <= e.startTime)))
    if (bad) return setProblem('calBadDates')
    if (manager && !e.subUnitId && nobody(e)) return setProblem('calAudience')
    if (isDuplicate(e, events)) return setProblem('calDuplicate')
    if (await run(() => saveEvent(session.identity.uid, e))) onDone()
  }

  return (
    <RecordForm busy={busy} error={error} problem={problem} onSubmit={() => void save()} onCancel={onDone}>
      {e.repeat !== 'none' && e.createdBy && <p className="text-muted sm:col-span-2">{t('calSeries')}</p>}
      <label className="sm:col-span-2">
        {t('actTitle')}
        <input required maxLength={80} className={field} value={e.title} onChange={(x) => set({ title: x.target.value })} />
      </label>
      <label>
        {t('calEventType')}
        <select className={field} value={e.type} onChange={(x) => set({ type: x.target.value })}>
          {Object.entries(home.categories).map(([id, c]) => (
            <option key={id} value={id}>
              {c.label[language]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2 self-end">
        <input type="checkbox" className="size-5" checked={allDay} onChange={(x) => set(x.target.checked ? { startTime: '', endTime: '' } : { startTime: '17:00', endTime: '19:00' })} />
        {t('calAllDay')}
      </label>
      <div className="flex gap-2">
        <label className="flex-1">
          {t('calFrom')}
          <input required type="date" className={field} value={e.fromDate} onChange={(x) => set({ fromDate: x.target.value, toDate: e.toDate < x.target.value ? x.target.value : e.toDate })} />
        </label>
        {!allDay && (
          <label>
            {t('prgStart')}
            <input required type="time" className={field} value={e.startTime} onChange={(x) => set({ startTime: x.target.value })} />
          </label>
        )}
      </div>
      <div className="flex gap-2">
        <label className="flex-1">
          {t('calTo')}
          <input required type="date" className={field} min={e.fromDate} value={e.toDate} onChange={(x) => set({ toDate: x.target.value })} />
        </label>
        {!allDay && (
          <label>
            {t('prgEnd')}
            <input required type="time" className={field} value={e.endTime} onChange={(x) => set({ endTime: x.target.value })} />
          </label>
        )}
      </div>
      {manager && <AudiencePicker value={e} units={units} onChange={(a) => set({ ...a, unitId: null, subUnitId: null })} />}
      {!manager && !cp && units.filter((u) => session.access!.unitIds.includes(u.id)).length > 1 && (
        <label>
          {t('unit')}
          <select className={field} value={e.unitId ?? ''} onChange={(x) => set({ unitId: x.target.value, unitIds: [x.target.value] })}>
            {units.filter((u) => session.access!.unitIds.includes(u.id)).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t('actPlace')}
        <input maxLength={80} className={field} value={e.place} onChange={(x) => set({ place: x.target.value })} />
      </label>
      <label>
        {t('wsLeads')}
        <input maxLength={80} className={field} value={e.lead} onChange={(x) => set({ lead: x.target.value })} />
      </label>
      <details className="sm:col-span-2">
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">{t('moreOptions')}</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('calRepeat')}
            <select className={field} value={e.repeat} onChange={(x) => set({ repeat: x.target.value as Repeat })}>
              {REPEATS.map((r) => (
                <option key={r} value={r}>
                  {t(REPEAT_KEYS[r])}
                </option>
              ))}
            </select>
          </label>
          {e.repeat !== 'none' && (
            <label>
              {t('calUntil')}
              <input type="date" className={field} min={e.fromDate} value={e.until ?? ''} onChange={(x) => set({ until: x.target.value || null })} />
            </label>
          )}
          <label>
            {t('calReminder')}
            <select className={field} value={e.reminderDays ?? ''} onChange={(x) => set({ reminderDays: x.target.value === '' ? null : Number(x.target.value) })}>
              <option value="">{t('calNoReminder')}</option>
              <option value="0">{t('calSameDay')}</option>
              {[1, 3, 7, 14].map((n) => (
                <option key={n} value={n}>
                  {fill(t('calDaysBefore'), { n: String(n) })}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('calLinkedActivity')}
            <select className={field} value={e.activityId ?? ''} onChange={(x) => set({ activityId: x.target.value || null })}>
              <option value="">—</option>
              {activities.filter((a) => !a.archived).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            {t('calDriveLink')}
            <input type="url" maxLength={500} className={field} value={e.driveUrl} onChange={(x) => set({ driveUrl: x.target.value })} pattern="https://(drive|docs)\.google\.com/.*" aria-invalid={!!e.driveUrl && !isDriveUrl(e.driveUrl)} />
          </label>
          <label className="sm:col-span-2">
            {t('calDescription')}
            <textarea rows={3} maxLength={1000} className={field} value={e.description} onChange={(x) => set({ description: x.target.value })} />
          </label>
        </div>
      </details>
      {overlap.length > 0 && (
        <p role="status" className="font-semibold text-negative sm:col-span-2">
          {fill(t('calClash'), { titles: overlap.join(', ') })}
        </p>
      )}
    </RecordForm>
  )
}

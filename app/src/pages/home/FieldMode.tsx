import { isCp } from '../../auth/model'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { isDriveUrl } from '../../activities/model'
import type { ProgrammeEntry } from '../../activities/plan'
import { useCatalog } from '../../activities/useKinds'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import type { Announcement } from '../../data/announcements'
import { saveRecord } from '../../data/children'
import { sessionState } from '../../home/logic'
import { useI18n } from '../../i18n/i18n'
import { AnnouncementCard } from '../AnnouncementCard'
import { buttonSecondary, field } from '../AuthScreen'
import { visibleSections, preparesActivity, type Active } from '../events/shared'
import { useList } from '../events/useRecords'
import { fill, useQuantity } from '../inventory/format'
import { card } from '../Page'
import { MEAL_KEYS, MEAL_ORDER, useProgramme } from './useProgramme'

const STATE_KEYS = { done: 'fieldDone', skipped: 'fieldSkip', current: 'fieldNow', upcoming: 'fieldUpcoming', unconfirmed: 'fieldUnconfirmed' } as const

/** The running activity, for a phone outdoors. Everything comes from the activity's own records. */
export function FieldMode({ session, activity, choices, announcements, time, onChoose, onLeave }: {
  session: Active
  activity: Activity
  choices: Activity[]
  announcements: Announcement[]
  time: string
  onChoose: (id: string) => void
  onLeave: () => void
}) {
  const { t } = useI18n()
  const { features, home } = useConfig()
  const quantity = useQuantity()
  const sections = visibleSections(session, activity, features.inventory)
  const { loaded, failed, day, total, sessions, current, next } = useProgramme(activity, time)
  const documents = useList(activity.id, 'documents').list ?? []
  const prepares = preparesActivity(session, activity)
  const [pending, setPending] = useState<string[]>([])
  const [error, setError] = useState(false)
  const [retime, setRetime] = useState<{ id: string; start: string; end: string } | null>(null)

  useEffect(() => {
    if (!pending.length) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [pending.length])

  const save = (entry: ProgrammeEntry) => {
    setPending((p) => [...p, entry.id])
    setError(false)
    // Resolves once the server has it: until then the screen says it is not saved.
    void saveRecord(session.identity.uid, activity.id, 'programme', entry)
      .catch(() => setError(true))
      .finally(() => setPending((p) => p.filter((x, i) => x !== entry.id || i !== p.indexOf(entry.id))))
  }

  const detail = (e: ProgrammeEntry) => (
    <>
      <p className="text-muted">{[`${e.start}–${e.end}`, e.place, e.leads].filter(Boolean).join(' · ')}</p>
      {e.description && <p className="mt-1 whitespace-pre-line">{e.description}</p>}
      {e.notes && <p className="text-muted italic">{e.notes}</p>}
      {e.equipment.length > 0 && <p className="mt-1">{e.equipment.map((n) => `${n.what} × ${quantity(n.quantity, 'piece')}`).join(', ')}</p>}
      {documents
        .filter((d) => e.documentIds.includes(d.id) && isDriveUrl(d.url))
        .map((d) => (
          <a key={d.id} href={d.url} target="_blank" rel="noopener noreferrer" className="mr-4 inline-flex min-h-11 items-center font-semibold text-primary underline">
            {d.title}
          </a>
        ))}
    </>
  )
  const big = 'flex min-h-14 items-center justify-center rounded-xl border border-line bg-white font-semibold'
  const small = 'inline-flex min-h-11 items-center font-semibold text-primary'

  return (
    <div className="mx-auto max-w-xl">
      <header className="mb-4 rounded-xl bg-primary-dark p-4 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{t('fieldMode')}</span>
          <button type="button" className="min-h-11 font-semibold underline" onClick={onLeave}>
            {t('fieldNormal')}
          </button>
        </div>
        <h1 className="text-xl font-bold">{activity.title}</h1>
        <p className="text-sm">{[total > 1 && fill(t('fieldDay'), { day: String(day + 1), total: String(total) }), activity.place].filter(Boolean).join(' · ')}</p>
        {choices.length > 1 && (
          <label className="mt-2 block text-sm">
            {t('fieldChoose')}
            <select className={`${field} text-ink`} value={activity.id} onChange={(e) => onChoose(e.target.value)}>
              {choices.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {pending.length > 0 && <p role="status" className="mb-3 rounded-lg bg-accent/25 p-3 text-sm font-semibold">{t('fieldUnsaved')}</p>}
      {(error || failed) && <p role="alert" className="mb-3 text-sm font-semibold text-negative">{t('genericError')}</p>}
      {announcements.map((a) => (
        <div key={a.id} className="mb-3">
          <AnnouncementCard a={a} />
        </div>
      ))}

      <section className={`${card} border-l-8 border-l-accent`}>
        {current ? (
          <>
            <p className="font-semibold text-muted">{t('fieldNow')}</p>
            <h2 className="text-2xl font-bold">{current.title}</h2>
            {detail(current)}
            {prepares && (
              <button type="button" className="mt-3 min-h-14 w-full rounded-xl bg-positive text-base font-bold text-white" onClick={() => save({ ...current, status: 'done' })}>
                ✓ {t('fieldDone')}
              </button>
            )}
          </>
        ) : (
          <p className="font-semibold">{t(loaded && sessions.length === 0 ? 'fieldNoProgramme' : 'fieldNothingNow')}</p>
        )}
      </section>

      {next && (
        <section className={card}>
          <p className="font-semibold text-muted">{t(next.day > day ? 'homeNextSession' : 'fieldNext')}</p>
          <h2 className="text-lg font-bold">{next.title}</h2>
          {next.day > day && <p className="text-muted">{fill(t('fieldDay'), { day: String(next.day + 1), total: String(total) })}</p>}
          {detail(next)}
        </section>
      )}

      <div className="mb-2 grid grid-cols-2 gap-3 text-sm">
        <Link to={`/events/${activity.id}?tab=participants`} className={big}>
          {t('homeAddAttendance')}
        </Link>
        {sections.includes('materials') && (
          <Link to={`/events/${activity.id}?tab=materials`} className={big}>
            {t('actMaterials')}
          </Link>
        )}
      </div>
      <div className="mb-4 flex flex-wrap gap-x-5 text-sm">
        {features.inventory && !isCp(session) && (
          <Link to="/inventory?log=1" className={small}>
            {t('fieldUse')}
          </Link>
        )}
        {(['programme', 'documents'] as const)
          .filter((s) => sections.includes(s))
          .map((s) => (
            <Link key={s} to={`/events/${activity.id}?tab=${s}`} className={small}>
              {t(s === 'programme' ? 'wsProgramme' : 'wsDocuments')}
            </Link>
          ))}
        {sections.includes('participants') && !isCp(session) && (
          <Link to={`/events/${activity.id}?tab=participants`} className={small}>
            {t('wsParticipants')}
          </Link>
        )}
      </div>

      {sessions.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-base font-bold">{t('fieldToday')}</h2>
          <ol>
            {sessions.map((e) => {
              const state = sessionState(e, time)
              return (
                <li key={e.id} className={`border-t border-line py-2 ${state === 'done' || state === 'skipped' ? 'text-muted' : ''}`}>
                  <div className="flex justify-between gap-2">
                    <span className={state === 'current' ? 'font-bold' : ''}>
                      <span className="mr-2 tabular-nums">{e.start}</span>
                      {e.title}
                    </span>
                    <span className={`shrink-0 ${state === 'unconfirmed' ? 'font-semibold text-negative' : 'text-muted'}`}>
                      {state === 'done' && '✓ '}
                      {t(STATE_KEYS[state])}
                    </span>
                  </div>
                  {prepares && state !== 'current' && (
                    <div className="flex flex-wrap gap-x-4">
                      {state === 'done' || state === 'skipped' ? (
                        <button type="button" className={small} onClick={() => save({ ...e, status: '' })}>
                          {t('fieldUndo')}
                        </button>
                      ) : (
                        <>
                          {state === 'unconfirmed' && (
                            <button type="button" className={small} onClick={() => save({ ...e, status: 'done' })}>
                              {t('fieldDone')}
                            </button>
                          )}
                          <button type="button" className={small} onClick={() => save({ ...e, status: 'skipped' })}>
                            {t('fieldSkip')}
                          </button>
                          <button type="button" className={small} onClick={() => setRetime({ id: e.id, start: e.start, end: e.end })}>
                            {t('fieldTime')}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {retime?.id === e.id && (
                    <form
                      className="flex flex-wrap items-end gap-2"
                      onSubmit={(x) => {
                        x.preventDefault()
                        if (retime.end <= retime.start) return
                        save({ ...e, start: retime.start, end: retime.end })
                        setRetime(null)
                      }}
                    >
                      <label>
                        {t('prgStart')}
                        <input required type="time" className={field} value={retime.start} onChange={(x) => setRetime({ ...retime, start: x.target.value })} />
                      </label>
                      <label>
                        {t('prgEnd')}
                        <input required type="time" className={field} value={retime.end} onChange={(x) => setRetime({ ...retime, end: x.target.value })} />
                      </label>
                      <button type="submit" className={buttonSecondary}>
                        {t('save')}
                      </button>
                      {retime.end <= retime.start && <p className="w-full text-negative">{t('prgBadTimes')}</p>}
                    </form>
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      )}
      {home.fieldMode.menu && sections.includes('menu') && <TodayMenu activity={activity} day={day} />}
    </div>
  )
}

function TodayMenu({ activity, day }: { activity: Activity; day: number }) {
  const { t } = useI18n()
  const extra = useCatalog('mealTypes')
  const list = useList(activity.id, 'meals').list ?? []
  const meals = list.filter((m) => m.day === day).sort((a, b) => MEAL_ORDER.indexOf(a.mealType) - MEAL_ORDER.indexOf(b.mealType))
  if (meals.length === 0) return null
  return (
    <section className={card}>
      <h2 className="mb-1 text-base font-bold">{t('fieldMenu')}</h2>
      <ul>
        {meals.map((m) => (
          <li key={m.id} className="border-t border-line py-2">
            <strong>{MEAL_KEYS[m.mealType] ? t(MEAL_KEYS[m.mealType]!) : extra.label(m.mealType)}</strong> · {m.dish}
            <span className="block text-muted">{fill(t('fieldPeople'), { n: String(m.people ?? activity.count) })}</span>
          </li>
        ))}
      </ul>
      <Link to={`/events/${activity.id}?tab=menu`} className="inline-flex min-h-11 items-center font-semibold text-primary">
        {t('fieldShopping')} →
      </Link>
    </section>
  )
}

import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { findType, scoutYear, yearLabel } from '../../activities/model'
import { inTerm, nextSaturday, saturdayFrom, TERMS, termDays, termOf, type Term } from '../../activities/term'
import { useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isCp, isManager, ledUnits } from '../../auth/model'
import { createActivity, setArchived, setMeetingDays, updateMeeting, watchActivities, type Activity } from '../../data/activities'
import { blankActivity } from '../../data/duplicate'
import { loadOrg } from '../../data/org'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { Icon } from '../../layout/Icon'
import { Failure, Loading } from '../../layout/States'
import type { Org } from '../../members/model'
import { AllUnits, UnitPicker } from '../../members/UnitPicker'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { PageTitle } from '../Page'
import { AimSelect } from './AimSelect'
import { Objectives } from './Objectives'
import { SwipeRow } from '../../layout/SwipeRow'
import { useDragRows } from '../../layout/useDragRows'
import { confirmDelete, toast } from '../../layout/toast'

/** A Unité's year as three trimestres: what each aims for, and what every réunion is about. */
export function Meetings({ title }: { title: string }) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const types = useTypes()
  const [params, setParams] = useSearchParams()
  const [org, setOrg] = useState<Org | null>(null)
  const [activities, setActivities] = useState<Activity[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setDate] = useState('')
  const [theme, setTheme] = useState('')
  const [aim, setAim] = useState('')
  const [note, setNote] = useState('')
  const [adding, setAdding] = useState(false)
  const { busy, error, run } = useAction()
  // The row being rewritten in place, and the one being dragged to another place in the list.
  const [editing, setEditing] = useState<{ id: string; title: string; aim: string; note: string; date: string } | null>(null)
  const drag = useDragRows((from, to) => move(from, to))

  useEffect(() => {
    if (session.status !== 'active') return
    loadOrg(session).then(setOrg, () => setFailed(true))
    return watchActivities(session, setActivities, () => setFailed(true))
  }, [session])

  if (session.status !== 'active') return null
  if (failed) return <Failure />
  if (!org || !activities) return <Loading />

  const manager = isManager(session)
  const units = org.units.filter((u) => u.active && (manager || session.access!.unitIds.includes(u.id)))
  const unit = units.find((u) => u.id === params.get('unit')) ?? (units.length === 1 ? units[0] : undefined)
  if (!unit)
    return (
      <>
        <PageTitle title={title} />
        <UnitPicker units={units} detail={() => t('navPrograms')} />
      </>
    )

  const now = today()
  const year = scoutYear(now)
  const term = (TERMS.find((n) => String(n) === params.get('term')) ?? termOf(now)) as Term
  const editable = ledUnits(session).includes(unit.id)
  // A new réunion always belongs to the trimestre on screen.
  const [first, last] = termDays(year, term)
  const open = (n: Term) => {
    const next = new URLSearchParams(params)
    next.set('term', String(n))
    setParams(next, { replace: true })
  }
  // Réunions, camps and outings alike: the whole trimestre in one table.
  const programme = activities.filter((a) => a.unitId === unit.id && findType(types, a.typeId).category === 'meetings' && !a.archived && a.state !== 'cancelled' && inTerm(a.fromDate, year, term))
  // Réunions are on Saturdays: the one after the last written, or the coming one.
  const latest = programme.at(-1)?.fromDate
  const saturday = latest ? nextSaturday(latest) : saturdayFrom(inTerm(now, year, term) ? now : first)
  const date = inTerm(picked, year, term) ? picked : inTerm(saturday, year, term) ? saturday : last
  const remove = (a: Activity) => confirmDelete(a.title, run, () => setArchived(a.id, true), () => setArchived(a.id, false))

  // The days stay where they are: the réunions take them in their new order.
  const move = (from: number, to: number) => {
    if (from === to) return
    const order = [...programme]
    order.splice(to, 0, ...order.splice(from, 1))
    const changed = order.flatMap((a, i) => (a.fromDate === programme[i]!.fromDate ? [] : [{ a, day: programme[i]!.fromDate }]))
    if (changed.length === 0) return
    const back = () => setMeetingDays(changed.map(({ a }) => ({ id: a.id, day: a.fromDate })))
    void run(() => setMeetingDays(changed.map(({ a, day }) => ({ id: a.id, day })))).then((ok) => ok && toast('meetMoved', { undo: () => void run(back) }))
  }
  const saveRow = async (e: FormEvent) => {
    e.preventDefault()
    const { id, title, aim, note, date } = editing!
    if (await run(() => updateMeeting(id, { title: title.trim(), aim: aim.trim(), note: note.trim(), fromDate: date, toDate: date }))) setEditing(null)
  }

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const type = findType(types, 'reunion')
    const from = { title: theme.trim(), typeId: type.id, unitId: unit.id, subUnitId: null, fromDate: date, toDate: date, sections: type.sections, place: '', sourceId: null }
    const ok = await run(() => createActivity({ ...blankActivity(session.identity.uid, from), aim: aim.trim(), note: note.trim() }))
    if (!ok) return
    setTheme('')
    setAim('')
    setNote('')
  }

  const audiences = [
    { audience: 'unit' as const, heading: unit.name },
    ...(unit.type === 'Troupe' ? [{ audience: 'haute' as const, heading: t('objHaute') }] : []),
    ...(isCp(session) ? [] : [{ audience: 'chefs' as const, heading: t('objChefs') }]),
  ]

  const short = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(dateLocale(language), { weekday: 'short', day: 'numeric', month: 'short' })
  // Date, title, but and note side by side, on a phone as on a computer.
  const columns = 'grid grid-cols-[3.25rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-2 break-words sm:grid-cols-[8rem_minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1.5fr)] sm:gap-4'

  return (
    <div className="space-y-6 text-sm">
      {/* Two sheets, so the objectives and the programme are told apart by the space between them. */}
      <div className="rounded-xl border border-line bg-white p-3 sm:p-8">
      <div className="mb-4 flex items-end justify-between gap-x-3 border-b border-line pb-3 sm:mb-8 sm:gap-x-6 sm:pb-5">
        <div className="min-w-0">
          <div className="-mb-2 sm:-mb-5">
            <PageTitle title={title} />
          </div>
          <p className="text-muted">
            {units.length > 1 && (
              <>
                <AllUnits />{' '}
              </>
            )}
            {unit.name} · {yearLabel(year)}
          </p>
        </div>
        <select aria-label={t('termLabel')} className="min-h-11 rounded-lg border-2 border-line bg-white px-3 text-base font-bold text-primary" value={term} onChange={(e) => open(Number(e.target.value) as Term)}>
          {TERMS.map((n) => (
            <option key={n} value={n}>
              {t('termLabel')} {n}
            </option>
          ))}
        </select>
      </div>

      <Objectives key={`${unit.id}-${year}-${term}`} uid={session.identity.uid} unitId={unit.id} year={year} term={term} audiences={audiences} editable={editable} />
      </div>

      {/* A CP is not shown what the maîtrise prepares, only the objectives meant for them. */}
      {!isCp(session) && (
      <div className="rounded-xl border border-line bg-white p-3 sm:p-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">{t('meetProgramme')}</h2>
        {editable && !adding && (
          <button type="button" className={buttonPrimary} onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {t('meetAdd')}
          </button>
        )}
      </div>
      <section>
        {programme.length === 0 ? (
          <p className="text-muted">{t('meetNone')}</p>
        ) : (
          <>
            <div className={`-mx-2 border-b-2 border-primary px-1 pb-1 font-bold text-muted sm:px-2 ${editable ? 'mr-20 pl-10 pointer-coarse:mr-0 sm:pl-11' : ''} ${columns}`} aria-hidden="true">
              <span>{t('attDate')}</span>
              <span>{t('attTitle')}</span>
              <span>{t('meetAim')}</span>
              <span>{t('meetNote')}</span>
            </div>
            <ul className="-mx-2">
              {programme.map((a, i) =>
                editing?.id === a.id ? (
                  <li key={a.id} className="border-b border-line">
                    <form
                      className="my-2 flex flex-wrap items-end gap-3 rounded-lg bg-canvas p-4"
                      onSubmit={(e) => void saveRow(e)}
                      onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                    >
                      <label>
                        {t('attDate')}
                        <input required type="date" min={first} max={last} className={field} value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} />
                      </label>
                      <label className="min-w-0 flex-1 basis-48">
                        {t('meetTheme')}
                        <input required autoFocus maxLength={80} className={field} value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
                      </label>
                      <AimSelect value={editing.aim} onChange={(aim) => setEditing({ ...editing, aim })} />
                      <label className="min-w-0 basis-32">
                        {t('meetNote')}
                        <input maxLength={200} className={field} value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
                      </label>
                      <button type="submit" className={buttonPrimary} disabled={busy || !editing.title.trim()}>
                        {t('save')}
                      </button>
                      <button type="button" className={buttonSecondary} onClick={() => setEditing(null)}>
                        {t('cancel')}
                      </button>
                    </form>
                  </li>
                ) : (
                <SwipeRow
                  key={a.id}
                  name={a.title}
                  disabled={busy}
                  onEdit={editable ? () => setEditing({ id: a.id, title: a.title, aim: a.aim ?? '', note: a.note ?? '', date: a.fromDate }) : undefined}
                  onRemove={editable ? () => remove(a) : undefined}
                  {...drag.row(i)}
                >
                  <div className="flex items-center">
                  {editable && (
                    // Dragged between two others, the réunion goes there. The arrow keys move it one place.
                    <button {...drag.handle(i)} aria-label={t('meetDrag').replace('{title}', () => a.title)} disabled={busy}>
                      <Icon name="grip" className="size-4" />
                    </button>
                  )}
                  <Link
                    to={`/meetings/${a.id}`}
                    className={`min-h-14 min-w-0 flex-1 px-1 py-2 hover:bg-primary-soft sm:px-2 ${columns} ${a.fromDate < now ? 'text-muted' : ''}`}
                  >
                    <span className="text-muted tabular-nums">{/* The day of the week is always the same: a phone leaves it out. */}
                      <span className="max-sm:hidden">{short(programme[drag.placeOf(i)]!.fromDate)}</span>
                      <span className="sm:hidden">{short(programme[drag.placeOf(i)]!.fromDate).replace(/^\S+ /, '')}</span></span>
                    <span className="font-bold text-primary">
                      {a.title}
                    </span>
                    <span>{a.aim}</span>
                    <span className="text-muted">{a.note}</span>
                  </Link>
                  {editable && (
                    <button
                      type="button"
                      className="pointer-coarse:hidden inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted sm:w-11 hover:bg-primary-soft hover:text-primary"
                      aria-label={`${t('edit')} : ${a.title}`}
                      disabled={busy}
                      onClick={() => setEditing({ id: a.id, title: a.title, aim: a.aim ?? '', note: a.note ?? '', date: a.fromDate })}
                    >
                      <Icon name="edit" className="size-4" />
                    </button>
                  )}
                  {editable && (
                    <button
                      type="button"
                      className="pointer-coarse:hidden inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-muted sm:w-11 hover:bg-negative-soft hover:text-negative"
                      aria-label={`${t('actRemove')} : ${a.title}`}
                      disabled={busy}
                      onClick={() => remove(a)}
                    >
                      <Icon name="close" className="size-4" />
                    </button>
                  )}
                  </div>
                </SwipeRow>
                ),
              )}
            </ul>
          </>
        )}
        {editable && adding && (
          <form className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-canvas p-4" onSubmit={(e) => void add(e)}>
            <label>
              {t('attDate')}
              <input required type="date" min={first} max={last} className={field} value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="min-w-0 flex-1 basis-48">
              {t('meetTheme')}
              <input required maxLength={80} className={field} value={theme} onChange={(e) => setTheme(e.target.value)} />
            </label>
            <AimSelect value={aim} onChange={setAim} />
            <label className="min-w-0 basis-32">
              {t('meetNote')}
              <input maxLength={200} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button type="submit" className={buttonPrimary} disabled={busy || !theme.trim()}>
              {t('meetAdd')}
            </button>
            <button type="button" className={buttonSecondary} onClick={() => setAdding(false)}>
              {t('cancel')}
            </button>
          </form>
        )}
        <Refusal error={error} />
      </section>
      </div>
      )}
    </div>
  )
}

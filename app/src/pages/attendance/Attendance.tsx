import { isCp, isManager } from '../../auth/model'
import { AllUnits, UnitPicker } from '../../members/UnitPicker'
import { Sections } from '../../members/SectionList'
import { groupingFor, sections } from '../../members/sections'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { newRecords, periodStart, sheetsRate, tally, today, type Period, type Sheet } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { createSheet, loadSheets } from '../../data/attendance'
import { loadMembers } from '../../data/members'
import { loadOrg } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import type { Member, Org } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { card, PageTitle } from '../Page'
import { percent } from './labels'
import { Failure, Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

function NewSheet({ uid, org, members, sheets, ownSubUnitsOnly, initial, onCancel }: {
  uid: string
  /** The day and Unité a réunion's roll call is for, when opened from it. */
  initial: { date: string | null; unitId: string | null }
  sheets: Sheet[]
  org: Org
  members: Member[]
  ownSubUnitsOnly: boolean
  onCancel: () => void
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const units = org.units.filter((u) => u.active)
  const [title, setTitle] = useState(t('attDefaultTitle'))
  const [date, setDate] = useState(initial.date ?? today())
  const [type, setType] = useState<Sheet['type']>('meeting')
  const [unitId, setUnitId] = useState(units.find((u) => u.id === initial.unitId)?.id ?? units[0]?.id ?? '')
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)

  const subUnits = org.subUnits.filter((s) => s.unitId === unitId && s.active)
  // A CP/Sizainier always takes attendance for their own sub-unit, never the whole unit.
  const subUnitId = chosen || (ownSubUnitsOnly ? (subUnits[0]?.id ?? '') : '')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const records = newRecords(members, unitId, subUnitId || null)
    if (Object.keys(records).length === 0) return setError('attEmptyRoster')
    // Two sheets for one meeting would count its attendance twice.
    const twin = sheets.some((s) => s.date === date && s.unitId === unitId && s.subUnitId === (subUnitId || null) && s.type === type)
    if (twin && !(await ask(t('attConfirmTwin')))) return
    setBusy(true)
    try {
      const id = await createSheet(uid, { title, date, type, unitId, subUnitId: subUnitId || null, records })
      // A roll call started from somewhere else: "back" returns there, not to the empty form.
      navigate(`/attendance/${id}`, { replace: window.location.search.includes('new=1') })
    } catch {
      setError('genericError')
      setBusy(false)
    }
  }

  return (
    <form className={`${card} grid gap-3 sm:grid-cols-2`} onSubmit={(e) => void submit(e)}>
      <label>
        {t('attTitle')}
        <input required maxLength={80} className={field} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        {t('attDate')}
        <input required type="date" className={field} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        {t('unit')}
        <select
          className={field}
          value={unitId}
          onChange={(e) => {
            setUnitId(e.target.value)
            setChosen('')
            setError(null)
          }}
        >
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('subUnits')}
        <select
          className={field}
          value={subUnitId}
          onChange={(e) => {
            setChosen(e.target.value)
            setError(null)
          }}
        >
          {!ownSubUnitsOnly && <option value="">{t('attWholeUnit')}</option>}
          {subUnits.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('attType')}
        <select className={field} value={type} onChange={(e) => setType(e.target.value as Sheet['type'])}>
          <option value="meeting">{t('attMeeting')}</option>
          <option value="event">{t('attEvent')}</option>
        </select>
      </label>
      <p role="alert" className="self-end font-semibold text-negative empty:hidden">
        {error && t(error)}
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy || !unitId || !title.trim()}>
          {t('attCreate')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

export function Attendance({ title }: { title: string }) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const [period, setPeriod] = useState<Period>('quarter')
  const [params, setParams] = useSearchParams()
  const unitId = params.get('unit') ?? ''
  const setUnitId = (id: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('unit', id)
    else next.delete('unit')
    setParams(next, { replace: true })
  }
  // Opened from "+ Ajouter" on the homepage.
  const [adding, setAdding] = useState(() => params.get('new') === '1')
  const [data, setData] = useState<{ org: Org; members: Member[]; sheets: Sheet[] } | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      const [org, members, sheets] = await Promise.all([loadOrg(session), loadMembers(session), loadSheets(session, periodStart(period))])
      setData({ org, members, sheets })
    } catch {
      setFailed(true)
    }
  }, [session, period])
  useEffect(() => void load(), [load])

  if (session.status !== 'active') return null
  if (failed) return <Failure />
  if (!data) return <Loading />

  const { org, members } = data
  const sheets = data.sheets.filter((s) => !unitId || s.unitId === unitId)
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((u) => u.id === id)?.name

  return (
    <>
      <PageTitle title={title} />
      {isManager(session) ? null : adding ? (
        <NewSheet
          uid={session.identity.uid}
          org={org}
          members={members}
          sheets={data.sheets}
          ownSubUnitsOnly={isCp(session)}
          initial={{ date: params.get('date'), unitId: params.get('unit') }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setAdding(true)}>
          {t('attNew')}
        </button>
      )}
      <section className={card}>
        <h2 className="mb-3 text-base font-bold">{t('attSheets')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('attPeriod')}
            <select className={field} value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              <option value="month">{t('attMonth')}</option>
              <option value="quarter">{t('attQuarter')}</option>
              <option value="year">{t('attYear')}</option>
            </select>
          </label>
          {org.units.length > 1 && (
            <label>
              {t('unit')}
              <select className={field} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">{t('mbrAllUnits')}</option>
                {org.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        <p className="mt-3 font-semibold">
          {t('attRate')} : {percent(sheetsRate(sheets))}
        </p>
        <p className="mb-2 text-muted">{t('attFormula')}</p>
        {groupingFor(session) === 'branch' && unitId && (
          <p>
            <AllUnits />
          </p>
        )}
        {groupingFor(session) === 'branch' && !unitId ? (
          <UnitPicker units={org.units} detail={(u) => `${t('attSheets')} : ${sheets.filter((s) => s.unitId === u.id).length}`} />
        ) : sheets.length === 0 ? (
          <p>{t('attNone')}</p>
        ) : (
          <Sections list={sections(groupingFor(session), sheets, (x) => x, org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
            {(list) => (
          <ul>
            {list.map((s) => {
              const count = tally(Object.values(s.records))
              return (
                <li key={s.id} className="border-t border-line">
                  <Link to={`/attendance/${s.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 hover:bg-canvas">
                    <span>
                      <strong className="text-primary">{s.title}</strong>{' '}
                      <span className="text-muted">
                        {new Date(`${s.date}T12:00:00`).toLocaleDateString(dateLocale(language))} · {name(org.units, s.unitId)}
                        {s.subUnitId && ` · ${name(org.subUnits, s.subUnitId) ?? ''}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span>
                        {count.present + count.late}/{Object.keys(s.records).length}
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${s.state === 'draft' ? 'bg-accent/25' : 'border border-positive bg-white text-positive'}`}>
                        {t(s.state === 'draft' ? 'attDraft' : 'attFinal')}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
            )}
          </Sections>
        )}
      </section>
    </>
  )
}

import { useEffect, useState } from 'react'
import { Sections } from '../../members/SectionList'
import { groupingFor, sections } from '../../members/sections'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { findType, isLive, progress, scoutYear, STATUS_KEYS, statusOf, yearLabel, type Status } from '../../activities/model'
import { useCategories, useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isCp, isManager, leadsUnits } from '../../auth/model'
import { watchActivities, type Activity } from '../../data/activities'
import { loadOrg } from '../../data/org'
import { useI18n } from '../../i18n/i18n'
import { fold, type Org } from '../../members/model'
import { recent } from '../../home/recent'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill } from '../inventory/format'
import { useDay } from '../inventory/LoanPanel'
import { card, PageTitle } from '../Page'
import { Cover } from './Cover'
import { NewActivity, type Start } from './NewActivity'
import { ProgressBar, StatusChip } from './shared'
import { Failure, Loading } from '../../layout/States'

/** The year's planner: what is being prepared, what is coming, then what is behind. */
export function Activities({ title }: { title: string }) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const day = useDay()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [activities, setActivities] = useState<Activity[] | null>(null)
  const [org, setOrg] = useState<Org>({ units: [], subUnits: [] })
  const [adding, setAdding] = useState<Start | null>(() => (params.get('new') === '1' ? 'blank' : null))
  const types = useTypes()
  const categories = useCategories()
  const [search, setSearch] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (session.status !== 'active') return
    loadOrg(session).then(setOrg, () => {})
    return watchActivities(session, setActivities, () => setFailed(true))
  }, [session])

  if (session.status !== 'active') return null
  if (failed) return <Failure />
  if (!activities) return <Loading />

  const now = today()
  // Kept in the address, so that coming back from a workspace shows the same view.
  const year = Number(params.get('year') ?? scoutYear(now))
  const unit = params.get('unit') ?? ''
  const category = params.get('category') ?? ''
  const status = params.get('status') ?? ''
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  // Who may start one: chiefs for their unit, the Chef de Groupe for the whole group, a CP for the patrouille.
  const leader = isManager(session) || leadsUnits(session) || isCp(session)

  const planned = activities.filter((a) => findType(types, a.typeId).category !== 'meetings')
  const shown = planned.filter(
    (a) =>
      scoutYear(a.fromDate) === year &&
      (!unit || a.unitId === unit) &&
      (!category || findType(types, a.typeId).category === category) &&
      (status === 'archived' ? a.archived : !a.archived && (!status || statusOf(a, now) === status)) &&
      fold(`${a.title} ${a.place}`).includes(fold(search)),
  )
  const past = (a: Activity) => a.state === 'completed' || a.toDate < now
  const groups = [
    { key: 'plnPreparing' as const, list: shown.filter((a) => (a.state === 'draft' || a.state === 'preparation') && !past(a)) },
    { key: 'plnComing' as const, list: shown.filter((a) => a.state === 'scheduled' && !past(a)) },
    // Past but never closed stays visible here, with its status.
    { key: 'plnPast' as const, list: shown.filter((a) => a.state !== 'cancelled' && past(a)).reverse() },
    { key: 'plnCancelled' as const, list: shown.filter((a) => a.state === 'cancelled') },
  ].filter((g) => g.list.length > 0)

  const where = (a: Activity) =>
    [
      a.unitId ? (org.subUnits.find((s) => s.id === a.subUnitId)?.name ?? org.units.find((u) => u.id === a.unitId)?.name) : t('wholeGroup'),
      a.fromDate === a.toDate ? day(a.fromDate) : fill(t('invPeriod'), { from: day(a.fromDate), to: day(a.toDate) }),
      a.place,
    ]
      .filter(Boolean)
      .join(' · ')

  const entry = (a: Activity) => {
    const type = findType(types, a.typeId)
    const ready = isLive(a.state) ? progress(a) : { done: 0, total: 0 }
    const camp = type.category === 'camps'
    const cover = camp ? type.cover : ''
    // A camp without a picture still gets a band, so the big cards line up.
    const band = camp && !cover.startsWith('upload:')
    return (
      <li key={a.id} className={camp ? '' : 'border-t border-line lg:col-span-full'}>
        <Link
          to={`/events/${a.id}`}
          className={
            camp
              ? 'flex h-full flex-col gap-3 overflow-hidden rounded-xl border border-line bg-white p-4 hover:border-primary'
              : 'flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 hover:bg-canvas'
          }
        >
          <Cover cover={cover} className="h-32 w-full rounded-lg object-cover" />
          {band && <span className="block h-2 rounded-full bg-positive" aria-hidden="true" />}
          <span>
            {camp && <span className="block text-xs font-bold tracking-wide text-positive uppercase">{type.label[language]}</span>}
            <strong className={`text-primary ${camp ? 'text-lg' : ''}`}>{a.title}</strong>
            <span className="block text-muted">{where(a)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-3">
            <ProgressBar {...ready} />
            <StatusChip status={statusOf(a, now)} />
          </span>
        </Link>
      </li>
    )
  }

  return (
    <>
      <PageTitle title={title} />
      {recent(session.identity.uid).length > 0 && (
        <p className="mb-4 flex flex-wrap items-center gap-x-4 text-sm">
          <span className="text-muted">{t('resume')}</span>
          {recent(session.identity.uid).map((r) => (
            <Link key={r.id} to={`/events/${r.id}${r.tab ? `?tab=${r.tab}` : ''}`} className="inline-flex min-h-11 items-center font-semibold text-primary">
              {r.title}
            </Link>
          ))}
        </p>
      )}
      <div className="mb-4 grid grid-cols-2 items-end gap-2 text-sm sm:flex sm:flex-wrap sm:gap-3">
        <label>
          {t('mbrStatus')}
          <select className={field} value={status} onChange={(e) => set('status', e.target.value)}>
            <option value="">{t('prgAll')}</option>
            {(Object.keys(STATUS_KEYS) as Status[]).map((s) => (
              <option key={s} value={s}>
                {t(STATUS_KEYS[s])}
              </option>
            ))}
            <option value="archived">{t('plnArchived')}</option>
          </select>
        </label>
        <label className="min-w-0 sm:min-w-40 sm:flex-1">
          {t('plnSearch')}
          <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {leader && !adding && (
          <>
            <button type="button" className={`${buttonPrimary} max-sm:col-span-2`} onClick={() => setAdding('blank')}>
              {t('actNew')}
            </button>
            {planned.length > 0 && !isCp(session) && (
              <button type="button" className={buttonSecondary} onClick={() => setAdding('previous')}>
                {t('dupButton')}
              </button>
            )}
          </>
        )}
      </div>
      {adding && (
        <NewActivity key={adding} initial={adding} session={session} org={org} activities={planned} onDone={(id) => navigate(`/events/${id}`, { replace: true })} onCancel={() => { setAdding(null); set('new', '') }} />
      )}
      <div role="group" aria-label={t('plnCategory')} className="tabs mb-4">
        {[{ id: '', label: t('prgAll') }, ...categories.filter((c) => c.id !== 'meetings')].map(({ id: c, label }) => (
          <button
            key={c}
            type="button"
            aria-pressed={category === c}
            className={`tab ${category === c ? 'tab-on' : ''}`}
            onClick={() => set('category', c)}
          >
            {label}
          </button>
        ))}
      </div>
      {groups.length === 0 && (
        <section className={card}>
          <p>{fill(t('plnEmpty'), { year: yearLabel(year) })}</p>
          {leader && <p className="text-muted">{t('plnEmptyHint')}</p>}
        </section>
      )}
      {groups.map((g) => (
        <section key={g.key} className="mb-6 text-sm">
          <h2 className="section-title mb-2">{t(g.key)}</h2>
          <Sections list={sections(groupingFor(session), g.list, (a) => (a.unitId ? { unitId: a.unitId, subUnitId: a.subUnitId } : null), org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
            {(list) => <ul className="grid gap-x-4 gap-y-2 lg:grid-cols-2 2xl:grid-cols-3">{list.map(entry)}</ul>}
          </Sections>
        </section>
      ))}
    </>
  )
}

import { useEffect, useState } from 'react'
import { memberTitle } from '../../members/branches'
import { AllUnits, UnitPicker } from '../../members/UnitPicker'
import { Sections } from '../../members/SectionList'
import { groupingFor, sections } from '../../members/sections'
import { Link, useSearchParams } from 'react-router-dom'
import { loadEntries, type Entry } from '../../data/catalogs'
import { loadAllProgress } from '../../data/progression'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { fold } from '../../members/model'
import { appliesTo, emptyProgress, PROGRESS_CATALOGS, type Progress, type ProgressCatalog, type ProgressStatus } from '../../progression/model'
import { field } from '../AuthScreen'
import { useRoster } from '../members/useRoster'
import { card, PageTitle } from '../Page'
import { PROGRESS_KEYS, progressChip } from './labels'
import { Failure, Loading } from '../../layout/States'

type Loaded = Record<ProgressCatalog, Entry[]> & { progress: Record<string, Progress> }

export function Progression({ title }: { title: string }) {
  const { session, data: roster, failed: rosterFailed } = useRoster()
  const { language, t } = useI18n()
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [params, setParams] = useSearchParams()
  const unitId = params.get('unit') ?? ''
  const setUnitId = (id: string) => {
    const next = new URLSearchParams(params)
    if (id) next.set('unit', id)
    else next.delete('unit')
    setParams(next, { replace: true })
  }
  const [chosen, setChosen] = useState('')
  const [status, setStatus] = useState<ProgressStatus | 'none' | ''>('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    if (session.status !== 'active' || !roster) return
    const ids = roster.members.filter((m) => !m.archived).map((m) => m.id)
    Promise.all([loadEntries('milestones'), loadEntries('badges'), loadAllProgress(session, ids)]).then(
      ([milestones, badges, progress]) => setData({ milestones, badges, progress }),
      () => setFailed(true),
    )
  }, [session, roster])

  if (session.status !== 'active') return null
  if (failed || rosterFailed) return <Failure />
  if (!roster || !data) return <Loading />

  const { units } = roster.org
  const [catalog, entryId] = chosen.split(':') as [ProgressCatalog | '', string]
  const entry = catalog ? data[catalog].find((e) => e.id === entryId) : undefined
  const needle = fold(search)

  const rows = roster.members
    .filter((m) => !m.archived && (!unitId || m.unitId === unitId) && fold(`${m.firstName} ${m.lastName}`).includes(needle))
    .flatMap((member) => {
      const unit = units.find((u) => u.id === member.unitId)
      const progress = data.progress[member.id] ?? emptyProgress()
      let shown = PROGRESS_CATALOGS.flatMap((c) =>
        data[c].flatMap((e) => {
          const award = progress[c][e.id]
          return award ? [{ key: `${c}:${e.id}`, label: e.label[language], award }] : []
        }),
      )
      if (entry && catalog) {
        // Tracking one item: only the members it concerns.
        if (!progress[catalog][entry.id] && !appliesTo(entry, unit?.type)) return []
        shown = shown.filter((s) => s.key === chosen)
      }
      if (status === 'none' && shown.length > 0) return []
      if (status && status !== 'none') {
        shown = shown.filter((s) => s.award.status === status)
        if (shown.length === 0) return []
      }
      return [{ member, unit, shown }]
    })

  return (
    <>
      <PageTitle title={title} />
      <section className={card}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>
            {t('prgSearch')}
            <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {units.length > 1 && (
            <label>
              {t('unit')}
              <select className={field} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
                <option value="">{t('mbrAllUnits')}</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('prgItem')}
            <select className={field} value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="">{t('prgAll')}</option>
              {PROGRESS_CATALOGS.map((c) => (
                <optgroup key={c} label={t(c === 'milestones' ? 'prgMilestones' : 'prgBadges')}>
                  {data[c]
                    .filter((e) => e.active)
                    .map((e) => (
                      <option key={e.id} value={`${c}:${e.id}`}>
                        {e.label[language]}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            {t('mbrStatus')}
            <select className={field} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              <option value="">{t('prgAll')}</option>
              <option value="none">{t('prgNotStarted')}</option>
              <option value="inProgress">{t('prgInProgress')}</option>
              <option value="awarded">{t('prgAwarded')}</option>
            </select>
          </label>
        </div>
        {groupingFor(session) === 'branch' && unitId && (
          <p>
            <AllUnits />
          </p>
        )}
        {groupingFor(session) === 'branch' && !unitId && !needle && !chosen && !status ? (
          <div className="mt-3">
            <UnitPicker
              units={units}
              detail={(u) => {
                const count = rows.filter((r) => r.member.unitId === u.id).length
                return `${count} ${memberTitle(u, count).toLowerCase()}`
              }}
            />
          </div>
        ) : (
          <>
        <p className="mt-3 mb-2 text-muted">
          {rows.length} {t('activeMembers').toLocaleLowerCase(language)}
        </p>
        <Sections list={sections(groupingFor(session), rows, (r) => r.member, roster.org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
          {(list) => (
        <ul>
          {list.map(({ member, unit, shown }) => (
            <li key={member.id} className="border-t border-line">
              <Link to={`/members/${member.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 hover:bg-canvas">
                <span>
                  <strong className="text-primary">
                    {member.firstName} {member.lastName}
                  </strong>{' '}
                  {units.length > 1 && <span className="text-muted">{unit?.name}</span>}
                </span>
                <span className="flex flex-wrap justify-end gap-1">
                  {shown.length === 0 && <span className="text-muted">{t('prgNotStarted')}</span>}
                  {shown.map((s) => (
                    <span key={s.key} className={progressChip(s.award.status)}>
                      {s.label} · {t(PROGRESS_KEYS[s.award.status])}
                      {entry && s.award.awardDate && ` · ${new Date(`${s.award.awardDate}T12:00:00`).toLocaleDateString(dateLocale(language))}`}
                    </span>
                  ))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
          )}
        </Sections>
          </>
        )}
      </section>
    </>
  )
}

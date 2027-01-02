import { toast } from '../../layout/toast'
import { AllUnits, UnitPicker } from '../../members/UnitPicker'
import { Sections } from '../../members/SectionList'
import { groupingFor, sections } from '../../members/sections'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { createMembers } from '../../data/members'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { BRANCH_NAMES, BRANCHES, memberTitle } from '../../members/branches'
import { exportRows } from '../../members/csv'
import { canEditAnyMember, canEditUnit, fold, nameKey } from '../../members/model'
import { Patrols } from '../../members/Patrols'
import { isManager, ledUnits } from '../../auth/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { PageTitle } from '../Page'
import { downloadCsv } from './download'
import { ImportPanel } from './ImportPanel'
import { MemberForm } from './MemberForm'
import { SexIcon } from './SexIcon'
import { useRoster } from './useRoster'
import { Failure, Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

export function Members({ title }: { title: string }) {
  const { t } = useI18n()
  const { session, data, failed, reload } = useRoster()
  const [search, setSearch] = useState('')
  const [params, setParams] = useSearchParams()
  const unitId = params.get('unit') ?? ''
  const [subUnitId, setSubUnitId] = useState('')
  const [branch, setBranch] = useState('')
  const [archived, setArchived] = useState(false)
  const [panel, setPanel] = useState<'add' | 'import' | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)

  if (session.status !== 'active') return null
  if (failed) return <Failure />
  if (!data) return <Loading />

  const { org, members } = data
  const editor = canEditAnyMember(session)
  const allowed = (id: string) => canEditUnit(session, id)
  const nameOf = (list: { id: string; name: string }[], id: string | null) => list.find((u) => u.id === id)?.name ?? '—'
  const needle = fold(search)
  // A sous-unité kept from another unit no longer applies.
  const activeSubUnit = org.subUnits.some((s) => s.id === subUnitId && (!unitId || s.unitId === unitId)) ? subUnitId : ''
  const shown = members.filter(
    (m) =>
      m.archived === archived &&
      (!unitId || m.unitId === unitId) &&
      (!activeSubUnit || m.subUnitId === activeSubUnit) &&
      (!branch || org.units.find((u) => u.id === m.unitId)?.type === branch) &&
      (!needle || fold(`${m.firstName} ${m.lastName}`).includes(needle)),
  )

  const unitOf = (id: string) => org.units.find((u) => u.id === id)
  // Boys/girls and branch only tell something apart when several units are visible.
  const manyUnits = org.units.length > 1
  const branches = BRANCH_NAMES.filter((b) => org.units.some((u) => u.type === b))
  const titleCounts = new Map<string, { unit: (typeof org.units)[number]; count: number }>()
  for (const m of shown) {
    const unit = unitOf(m.unitId)
    if (!unit) continue
    const key = memberTitle(unit)
    titleCounts.set(key, { unit, count: (titleCounts.get(key)?.count ?? 0) + 1 })
  }

  const grouping = groupingFor(session)
  const manager = isManager(session)
  // The one Unité on screen, if there is only one, for those who may see its patrouilles.
  const open = unitOf(unitId) ?? (org.units.length === 1 ? org.units[0] : undefined)
  const patrolsOf = open && (manager || ledUnits(session).includes(open.id)) ? open : undefined
  // Within a section, one list per Unité and sous-unité.
  const groupsOf = (list: typeof shown) =>
    [...new Set(list.map((x) => `${x.unitId}|${x.subUnitId ?? ''}`))]
      .map((key) => {
        const [unit = '', sub = ''] = key.split('|')
        return {
          key,
          unit: unitOf(unit)?.name ?? '—',
          subUnit: sub ? nameOf(org.subUnits, sub) : t('mbrNoSubUnit'),
          members: list.filter((x) => x.unitId === unit && (x.subUnitId ?? '') === sub),
        }
      })
      .sort((a, b) => a.unit.localeCompare(b.unit) || a.subUnit.localeCompare(b.subUnit))

  return (
    <>
      <PageTitle title={manager && unitOf(unitId) ? unitOf(unitId)!.name : title} />
      {editor && (
        <div className="mb-4 grid grid-cols-2 gap-2 text-sm max-sm:[&>button]:px-2 sm:flex sm:flex-wrap">
          <button type="button" className={`${buttonPrimary} max-sm:col-span-2`} onClick={() => setPanel('add')}>
            {t('mbrAdd')}
          </button>
          <button type="button" className={buttonSecondary} onClick={() => setPanel('import')}>
            {t('mbrImport')}
          </button>
          <button
            type="button"
            className={buttonSecondary}
            disabled={shown.length === 0}
            onClick={() => void ask(t('mbrConfirmExport')).then((yes) => yes && downloadCsv('membres.csv', exportRows(shown, org)))}
          >
            {t('mbrExport')}
          </button>
        </div>
      )}
      <p role="status" className="mb-2 text-sm font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {panel === 'add' && (
        <section className="mb-4 rounded-2xl border border-line bg-white p-5">
          <MemberForm
            org={org}
            allowed={allowed}
            onCancel={() => setPanel(null)}
            onSubmit={async (member) => {
              // The same check the import makes.
              if (members.some((m) => nameKey(m) === nameKey(member)) && !(await ask(t('mbrConfirmDuplicate')))) return
              return createMembers(session.identity.uid, [member]).then(
                async () => {
                  setPanel(null)
                  toast('saved')
                  await reload()
                },
                () => setMessage('genericError'),
              )
            }}
          />
        </section>
      )}
      {panel === 'import' && (
        <ImportPanel uid={session.identity.uid} org={org} existing={members} allowed={allowed} onDone={() => void reload()} onClose={() => setPanel(null)} />
      )}

      {patrolsOf && <Patrols key={patrolsOf.id} unit={patrolsOf} org={org} members={members} onSaved={async () => void (await reload())} />}

      <section className="rounded-2xl border border-line bg-white p-5 text-sm">
        <h2 className="mb-3 text-base font-bold">{t('mbrRoster')}</h2>
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          <label className="max-sm:col-span-2">
            {t('mbrSearch')}
            <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <label>
            {t('subUnits')}
            <select className={field} value={activeSubUnit} onChange={(e) => setSubUnitId(e.target.value)}>
              <option value="">{t('mbrAllSubUnits')}</option>
              {org.subUnits
                .filter((s) => !unitId || s.unitId === unitId)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </label>
          {branches.length > 1 && (
            <label>
              {t('grpType')}
              <select
                className={field}
                value={branch}
                onChange={(e) => {
                  setBranch(e.target.value)
                  const next = new URLSearchParams(params)
                  next.delete('unit')
                  setParams(next, { replace: true })
                  setSubUnitId('')
                }}
              >
                <option value="">{t('allBranches')}</option>
                {branches.map((b) => (
                  <option key={b} value={b}>
                    {b} · {BRANCHES[b].M[1]}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('mbrStatus')}
            <select className={field} value={archived ? 'archived' : 'active'} onChange={(e) => setArchived(e.target.value === 'archived')}>
              <option value="active">{t('active')}</option>
              <option value="archived">{t('mbrArchived')}</option>
            </select>
          </label>
        </div>
        <p className="mt-3 text-muted">
          {shown.length} {t('mbrCount')}
          {[...titleCounts.values()].map(({ unit, count }) => ` · ${count} ${memberTitle(unit, count).toLowerCase()}`)}
        </p>
        {grouping === 'branch' && unitId && (
          <p>
            {manager ? <Link to="/group">{t('units')}</Link> : <AllUnits />}
          </p>
        )}
        {/* The group as a whole is too long to read: its members are reached through their Unité. */}
        {grouping === 'branch' && !unitId && !needle && !activeSubUnit ? (
          <div className="mt-2">
            <UnitPicker
              units={org.units.filter((u) => (!branch || u.type === branch) && (u.active || shown.some((x) => x.unitId === u.id)))}
              detail={(u) => {
                const count = shown.filter((x) => x.unitId === u.id).length
                return `${count} ${memberTitle(u, count).toLowerCase()}`
              }}
            />
          </div>
        ) : shown.length === 0 ? (
          <p>{t('mbrNone')}</p>
        ) : (
          <Sections list={sections(grouping, shown, (x) => x, org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
            {(list) => (
          <div className="mt-2 space-y-5">
            {groupsOf(list).map((g) => (
              <section key={g.key}>
                {grouping !== 'patrol' && (
                <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b-2 border-primary/25 pb-1 text-base font-bold">
                  <span>
                    {g.unit}
                    {g.subUnit && <span className="font-semibold text-muted"> · {g.subUnit}</span>}
                  </span>
                  <span className="text-sm font-semibold text-muted tabular-nums">{g.members.length}</span>
                </h3>
                )}
                <ul className="grid grid-cols-2 gap-x-3 sm:gap-x-6 xl:grid-cols-3">
                  {g.members.map((m) => (
                    <li key={m.id} className="border-b border-line">
                      <Link to={`/members/${m.id}`} className="flex min-h-12 flex-wrap items-center gap-2 py-2 hover:bg-canvas">
                        <strong className="text-primary">
                          {m.firstName} {m.lastName}
                        </strong>
                        {manyUnits && unitOf(m.unitId) && (
                          <>
                            <SexIcon sex={unitOf(m.unitId)!.sex} />
                            <span className="chip bg-canvas">{memberTitle(unitOf(m.unitId)!)}</span>
                          </>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
            )}
          </Sections>
        )}
      </section>
    </>
  )
}

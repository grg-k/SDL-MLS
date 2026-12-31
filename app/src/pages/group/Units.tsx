import { toast } from '../../layout/toast'
import { Sections } from '../../members/SectionList'
import { sections, toneOf } from '../../members/sections'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { isManager, isUnitChief, ledUnits, type Role } from '../../auth/model'
import { loadDirectory, type Directory } from '../../data/accounts'
import { loadMembers } from '../../data/members'
import { loadOrg, saveSubUnit, saveUnit } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { BRANCH_NAMES, BRANCHES, fullName, memberTitle, shortName, type Branch } from '../../members/branches'
import { fold, type Member, type Org, type SubUnit, type Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { SexIcon } from '../members/SexIcon'

type Editing = { kind: 'unit'; value: Omit<Unit, 'id'> & { id?: string } } | { kind: 'sub'; value: Omit<SubUnit, 'id'> & { id?: string } }

export function Units() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [data, setData] = useState<{ org: Org; members: Member[]; directory: Directory | null } | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)
  // A second press before the first save ends would create a second unit.
  const saving = useRef(false)
  const [search, setSearch] = useState('')

  const reload = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      // Only these two may read other people's accounts, so only they are shown who leads what.
      const [org, members, directory] = await Promise.all([loadOrg(session), loadMembers(session), isManager(session) || isUnitChief(session) ? loadDirectory(session) : null])
      setData({ org, members, directory })
    } catch {
      setMessage('genericError')
    }
  }, [session])
  useEffect(() => void reload(), [reload])

  if (!data) return <p>{t(message ?? 'loading')}</p>
  const { org, members, directory } = data
  if (session.status !== 'active') return null
  // The Chef de Groupe creates units; a unit's chiefs create its sizaines, patrouilles and équipes.
  const makesUnits = isManager(session)
  const leads = (unitId: string) => ledUnits(session).includes(unitId)
  const present = members.filter((m) => !m.archived)

  const needle = fold(search)
  const found = needle ? present.filter((m) => [`${m.firstName} ${m.lastName}`, `${m.lastName} ${m.firstName}`].some((name) => fold(name).includes(needle))) : []
  const results = () => (
    <div className="mt-2">
      <p role="status" className="text-muted">
        {found.length === 0 ? t('mbrNone') : found.length > 20 ? t('mbrKeepTyping') : ''}
      </p>
      <ul className="space-y-2">
        {found.slice(0, 20).map((m) => {
          const u = org.units.find((x) => x.id === m.unitId)
          const s = org.subUnits.find((x) => x.id === m.subUnitId)
          return (
            <li key={m.id} className={u && `tone-${toneOf(u.type)}`}>
              <Link to={`/members/${m.id}`} className="branch-card flex min-h-16 flex-col justify-center rounded-xl border border-line bg-white px-4 py-2 hover:border-primary">
                <strong className="text-base text-primary">
                  {m.firstName} {m.lastName}
                </strong>
                <span className="text-muted">{[u?.name, s?.name].filter(Boolean).join(' · ')}</span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )

  const holders = (role: Role, holds: (ids: { unitIds: string[]; subUnitIds: string[] }) => boolean) =>
    (directory?.profiles ?? []).filter((p) => {
      const access = directory!.access.get(p.uid)
      return access?.enabled && access.role === role && holds(access)
    })
  const names = (list: { displayName: string }[]) => list.map((p) => p.displayName).join(', ')
  const who = (role: Role, list: { displayName: string }[]) => (
    <p className="py-1">
      <span className="text-muted">{t(role)} : </span>
      {list.length ? <strong>{names(list)}</strong> : <span className="text-muted">{t('mdgNone')}</span>}
    </p>
  )

  const save = async (next: Editing) => {
    if (saving.current) return
    saving.current = true
    setMessage(null)
    try {
      if (next.kind === 'unit') await saveUnit(next.value)
      else await saveSubUnit(next.value)
      setEditing(null)
      toast('saved')
      await reload()
    } catch {
      setMessage('genericError')
    }
    saving.current = false
  }

  const nextOrder = (list: { order: number }[]) => Math.max(-1, ...list.map((u) => u.order)) + 1

  // The kind (branch, or sizaine/patrouille/équipe) is shown before the name box and saved as part of it.
  const kindOf = (current: Editing) => {
    if (current.kind === 'unit') return current.value.type
    const branch = org.units.find((u) => u.id === current.value.unitId)!.type
    return BRANCHES[branch].subUnit
  }

  const form = (current: Editing) => {
    const kind = kindOf(current)
    const typed = shortName(kind, current.value.name)
    const set = (change: { name?: string; type?: string; sex?: 'M' | 'F' }) => setEditing({ ...current, value: { ...current.value, ...change } } as Editing)
    return (
      <form
        className="my-2 flex flex-wrap items-end gap-3 rounded-lg bg-canvas p-3"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void save({ ...current, value: { ...current.value, type: kind, name: fullName(kind, typed) } } as Editing)
        }}
      >
        {current.kind === 'unit' && !current.value.id && (
          <label className="min-w-0 flex-1 basis-40">
            {t('grpType')}
            <select className={`${field} bg-white`} value={kind} onChange={(e) => set({ type: e.target.value as Branch, name: typed })}>
              {BRANCH_NAMES.map((b) => (
                <option key={b} value={b}>
                  {b} ({BRANCHES[b].ages} {t('grpAges')})
                </option>
              ))}
            </select>
          </label>
        )}
        {current.kind === 'unit' && (
          <fieldset className="flex gap-2">
            {(['M', 'F'] as const).map((sex) => (
              <label key={sex} className="flex min-h-11 min-w-16 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3">
                <input type="radio" name="sex" required checked={current.value.sex === sex} onChange={() => set({ sex })} />
                <SexIcon sex={sex} />
              </label>
            ))}
          </fieldset>
        )}
        <label className="min-w-0 flex-1 basis-40">
          {t('grpName')}
          <span className="flex items-center gap-2">
            <span className="mt-1 font-semibold">{kind}</span>
            <input required maxLength={60} className={`${field} bg-white`} value={typed} onChange={(e) => set({ name: e.target.value })} />
          </span>
        </label>
        <button type="submit" className={buttonPrimary} disabled={!typed.trim()}>
          {t('save')}
        </button>
        <button type="button" className={buttonSecondary} onClick={() => setEditing(null)}>
          {t('cancel')}
        </button>
      </form>
    )
  }

  const actions = (next: Editing) => (
    <button type="button" className={buttonSecondary} onClick={() => setEditing(next)}>
      {t('edit')}
    </button>
  )

  const subUnit = (u: Unit, s: SubUnit) => {
    const own = present.filter((m) => m.subUnitId === s.id)
    const cps = holders('subUnitLeader', (a) => a.subUnitIds.includes(s.id))
    return (
      <li key={s.id}>
        <details className="fold rounded-lg border border-line px-3">
          <summary>
            <span>
              <strong className="text-primary">{s.name}</strong>{' '}
              <span className="text-muted">
                · {own.length}
                {cps.length > 0 && ` · ${names(cps)}`}
              </span>
              {!s.active && <span className="ml-2 text-negative">{t('grpRetired')}</span>}
            </span>
          </summary>
          <div className="border-t border-line py-2">
            {directory && who('subUnitLeader', cps)}
            <ul className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
              {own.map((m) => (
                <li key={m.id}>
                  <Link to={`/members/${m.id}`} className="flex min-h-11 items-center rounded hover:bg-canvas">
                    {m.firstName} {m.lastName}
                  </Link>
                </li>
              ))}
            </ul>
            {leads(u.id) && <div className="mt-2">{actions({ kind: 'sub', value: s })}</div>}
            {editing?.kind === 'sub' && editing.value.id === s.id && form(editing)}
          </div>
        </details>
      </li>
    )
  }

  const unit = (u: Unit, alone: boolean) => {
    // A retired sizaine only matters to whoever can bring it back.
    const subs = org.subUnits.filter((s) => s.unitId === u.id && (s.active || leads(u.id)))
    const count = present.filter((m) => m.unitId === u.id).length
    const chiefs = holders('unitLeader', (a) => a.unitIds.includes(u.id))
    return (
      <li key={u.id}>
        <details className="fold branch-card rounded-xl border border-line bg-white px-4" open={alone || undefined}>
          <summary className="py-2">
            <span>
              <strong className="text-base text-primary">{u.name}</strong> <SexIcon sex={u.sex} />
              {!u.active && <span className="ml-2 text-negative">{t('grpRetired')}</span>}
              <span className="block text-muted">
                {count} {memberTitle(u, count).toLowerCase()}
                {makesUnits && ` · ${names(chiefs) || t('mdgNoChief')}`}
              </span>
            </span>
          </summary>
          <div className="border-t border-line py-3">
            {makesUnits && (
              <>
                {who('unitLeader', chiefs)}
                {who('assistantUnitLeader', holders('assistantUnitLeader', (a) => a.unitIds.includes(u.id)))}
              </>
            )}
            <ul className="my-2 space-y-2">{subs.map((s) => subUnit(u, s))}</ul>
            <div className="flex flex-wrap items-center gap-2">
              <Link to={`/members?unit=${u.id}`} className={buttonSecondary}>
                {t('mdgAllMembers')}
              </Link>
              {leads(u.id) && (
                <button
                  type="button"
                  className={buttonSecondary}
                  onClick={() => setEditing({ kind: 'sub', value: { unitId: u.id, name: '', type: BRANCHES[u.type].subUnit, order: nextOrder(subs), active: true } })}
                >
                  {t('grpAddSubUnit')} ({BRANCHES[u.type].subUnit})
                </button>
              )}
              {makesUnits && actions({ kind: 'unit', value: u })}
            </div>
            {editing?.kind === 'unit' && editing.value.id === u.id && form(editing)}
            {editing?.kind === 'sub' && !editing.value.id && editing.value.unitId === u.id && form(editing)}
          </div>
        </details>
      </li>
    )
  }

  return (
    <div className="text-sm">
      <p className="mb-3 text-muted">{t('mdgHelp')}</p>
      <p role="status" className="mb-2 font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {makesUnits && (
        <div className="mb-3">
          <label className="block font-semibold">
            {t('mbrSearch')}
            <input type="search" className={`${field} bg-white`} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {needle && results()}
        </div>
      )}
      <div hidden={!!needle}>
      {!makesUnits ? null : editing?.kind === 'unit' && !editing.value.id ? (
        form(editing)
      ) : (
        <button
          type="button"
          className={buttonPrimary}
          onClick={() => setEditing({ kind: 'unit', value: { name: '', type: 'Troupe', sex: 'M', order: nextOrder(org.units), active: true } })}
        >
          {t('grpAddUnit')}
        </button>
      )}
      {makesUnits && (
        <details className="fold tone-mdg mt-4">
          <summary className="branch-head">
            <span>MDG · Maîtrise de Groupe</span>
          </summary>
          <div className="branch-card rounded-xl border border-line bg-white px-4 py-2">{who('groupLeader', holders('groupLeader', () => true))}</div>
        </details>
      )}
      <Sections collapsible list={sections('branch', org.units, (u) => ({ unitId: u.id }), org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
        {(list) => <ul className="space-y-2">{list.map((u) => unit(u, org.units.length === 1))}</ul>}
      </Sections>
      </div>
    </div>
  )
}

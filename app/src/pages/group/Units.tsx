import { Sections } from '../../members/SectionList'
import { sections, toneOf } from '../../members/sections'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import type { Role } from '../../auth/model'
import { loadDirectory, type Directory } from '../../data/accounts'
import { loadMembers } from '../../data/members'
import { loadOrg } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { memberTitle } from '../../members/branches'
import { fold, type Member, type Org, type Unit } from '../../members/model'
import { OrgForm, type Editing } from '../../members/OrgForm'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { SexIcon } from '../members/SexIcon'

/** The Chef de Groupe's Unités. Each one's members and patrouilles are on the members screen. */
export function Units() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [data, setData] = useState<{ org: Org; members: Member[]; directory: Directory } | null>(null)
  const [editing, setEditing] = useState<Editing | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)
  const [search, setSearch] = useState('')

  const reload = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      const [org, members, directory] = await Promise.all([loadOrg(session), loadMembers(session), loadDirectory(session)])
      setData({ org, members, directory })
    } catch {
      setMessage('genericError')
    }
  }, [session])
  useEffect(() => void reload(), [reload])

  if (!data) return <p>{t(message ?? 'loading')}</p>
  const { org, members, directory } = data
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
    directory.profiles.filter((p) => {
      const access = directory.access.get(p.uid)
      return access?.enabled && access.role === role && holds(access)
    })
  const names = (list: { displayName: string }[]) => list.map((p) => p.displayName).join(', ')
  const who = (role: Role, list: { displayName: string }[]) => (
    <p className="py-1">
      <span className="text-muted">{t(role)} : </span>
      {list.length ? <strong>{names(list)}</strong> : <span className="text-muted">{t('mdgNone')}</span>}
    </p>
  )

  const done = async () => {
    setEditing(null)
    await reload()
  }
  const form = (current: Editing) => <OrgForm initial={current} onDone={done} onCancel={() => setEditing(null)} />

  const unit = (u: Unit, alone: boolean) => {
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
                {count} {memberTitle(u, count).toLowerCase()} · {names(chiefs) || t('mdgNoChief')}
              </span>
            </span>
          </summary>
          <div className="border-t border-line py-3">
            {who('unitLeader', chiefs)}
            {who('assistantUnitLeader', holders('assistantUnitLeader', (a) => a.unitIds.includes(u.id)))}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Link to={`/members?unit=${u.id}`} className={buttonSecondary}>
                {t('mdgAllMembers')}
              </Link>
              <button type="button" className={buttonSecondary} onClick={() => setEditing({ kind: 'unit', value: u })}>
                {t('edit')}
              </button>
            </div>
            {editing?.kind === 'unit' && editing.value.id === u.id && form(editing)}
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
      <div className="mb-3">
        <label className="block font-semibold">
          {t('mbrSearch')}
          <input type="search" className={`${field} bg-white`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {needle && results()}
      </div>
      <div hidden={!!needle}>
      {editing?.kind === 'unit' && !editing.value.id ? (
        form(editing)
      ) : (
        <button
          type="button"
          className={buttonPrimary}
          onClick={() => setEditing({ kind: 'unit', value: { name: '', type: 'Troupe', sex: 'M', order: Math.max(-1, ...org.units.map((u) => u.order)) + 1, active: true } })}
        >
          {t('grpAddUnit')}
        </button>
      )}
      <details className="fold tone-mdg mt-4">
        <summary className="branch-head">
          <span>MDG · Maîtrise de Groupe</span>
        </summary>
        <div className="branch-card rounded-xl border border-line bg-white px-4 py-2">{who('groupLeader', holders('groupLeader', () => true))}</div>
      </details>
      <Sections collapsible list={sections('branch', org.units, (u) => ({ unitId: u.id }), org, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
        {(list) => <ul className="space-y-2">{list.map((u) => unit(u, org.units.length === 1))}</ul>}
      </Sections>
      </div>
    </div>
  )
}

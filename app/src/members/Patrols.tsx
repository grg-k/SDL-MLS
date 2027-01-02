import { useEffect, useState } from 'react'
import { useAuth } from '../auth/context'
import { isManager, isUnitChief, ledUnits } from '../auth/model'
import { loadDirectory, type Directory } from '../data/accounts'
import { useI18n } from '../i18n/i18n'
import { buttonSecondary } from '../pages/AuthScreen'
import { BRANCHES } from './branches'
import type { Member, Org, Unit } from './model'
import { OrgForm } from './OrgForm'

/** A Unité's sizaines / patrouilles / équipes, who leads each, and (for its chiefs) adding and renaming them. */
export function Patrols({ unit, org, members, onSaved }: { unit: Unit; org: Org; members: Member[]; onSaved: () => Promise<unknown> }) {
  const { session } = useAuth()
  const { t } = useI18n()
  const [directory, setDirectory] = useState<Directory | null>(null)
  // The id being renamed, or '' for a new one.
  const [editing, setEditing] = useState<string | null>(null)

  useEffect(() => {
    // Only these two may read other people's accounts, so only they are shown who leads what.
    if (session.status !== 'active' || !(isManager(session) || isUnitChief(session))) return
    loadDirectory(session).then(setDirectory, () => setDirectory(null))
  }, [session])

  if (session.status !== 'active') return null
  const editable = ledUnits(session).includes(unit.id)
  // A retired one only matters to whoever can bring it back.
  const subs = org.subUnits.filter((s) => s.unitId === unit.id && (s.active || editable))
  const leaders = (subUnitId: string) =>
    (directory?.profiles ?? [])
      .filter((p) => {
        const access = directory!.access.get(p.uid)
        return access?.enabled && access.role === 'subUnitLeader' && access.subUnitIds.includes(subUnitId)
      })
      .map((p) => p.displayName)
      .join(', ')
  const done = async () => {
    setEditing(null)
    await onSaved()
  }
  const kind = BRANCHES[unit.type].subUnit

  return (
    <details className="fold mb-4 rounded-2xl border border-line bg-white px-5 text-sm">
      <summary className="py-3">
        <span className="text-base font-bold">
          {t('subUnits')} · {subs.length}
        </span>
      </summary>
      <div className="border-t border-line py-3">
        <ul className="grid gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
          {subs.map((s) => (
            <li key={s.id} className="border-b border-line py-2">
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-primary">{s.name}</strong>
                  <span className="text-muted"> · {members.filter((m) => m.subUnitId === s.id && !m.archived).length}</span>
                  {!s.active && <span className="ml-2 text-negative">{t('grpRetired')}</span>}
                  {directory && (
                    <span className="block text-muted">
                      {t('subUnitLeader')} : {leaders(s.id) || t('mdgNone')}
                    </span>
                  )}
                </span>
                {editable && (
                  <button type="button" className={buttonSecondary} onClick={() => setEditing(s.id)}>
                    {t('edit')}
                  </button>
                )}
              </div>
              {editing === s.id && <OrgForm initial={{ kind: 'sub', value: s }} branch={unit.type} onDone={done} onCancel={() => setEditing(null)} />}
            </li>
          ))}
        </ul>
        {editable &&
          (editing === '' ? (
            <OrgForm
              initial={{ kind: 'sub', value: { unitId: unit.id, name: '', type: kind, order: Math.max(-1, ...subs.map((s) => s.order)) + 1, active: true } }}
              branch={unit.type}
              onDone={done}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <button type="button" className={`${buttonSecondary} mt-3`} onClick={() => setEditing('')}>
              {t('grpAddSubUnit')} ({kind})
            </button>
          ))}
      </div>
    </details>
  )
}

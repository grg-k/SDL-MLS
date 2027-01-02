import { toast } from '../layout/toast'
import { Sections } from '../members/SectionList'
import { groupingFor, sections } from '../members/sections'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/context'
import { assignableRoles, assignmentSchema, isManager, type Access, type Assignment, type Role } from '../auth/model'
import { cancelInvitation, createInvitation, loadDirectory, saveAccess, type Directory } from '../data/accounts'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from './AuthScreen'
import { PageTitle } from './Page'
import { Loading } from '../layout/States'
import { ask } from '../layout/Confirm'

const card = 'panel mb-4'
const row = 'flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0'

function scopeText(a: Assignment, directory: Directory, everyone: string) {
  if (a.role === 'groupLeader') return everyone
  const list = a.role === 'subUnitLeader' ? directory.subUnits : directory.units
  const ids = a.role === 'subUnitLeader' ? a.subUnitIds : a.unitIds
  return ids.map((id) => list.find((u) => u.id === id)?.name ?? id).join(', ')
}

const placeOf = (a: Assignment) => (a.role === 'groupLeader' ? null : { unitId: a.unitIds[0]!, subUnitId: a.subUnitIds[0] ?? null })

function RoleForm(props: {
  directory: Directory
  roles: Role[]
  initial?: Assignment
  submitLabel: string
  onSubmit: (assignment: Assignment) => void
  onCancel?: () => void
}) {
  const { directory, roles, initial } = props
  const { t } = useI18n()
  const [role, setRole] = useState<Role>(initial?.role ?? roles[0]!)
  const [unitIds, setUnitIds] = useState(initial?.unitIds ?? [])
  const [unitId, setUnitId] = useState(initial?.unitIds[0] ?? directory.units[0]?.id ?? '')
  const [subUnitIds, setSubUnitIds] = useState(initial?.subUnitIds ?? [])

  const assignment: Assignment =
    role === 'groupLeader'
      ? { role, unitIds: [], subUnitIds: [] }
      : role !== 'subUnitLeader'
        ? { role, unitIds, subUnitIds: [] }
        : { role, unitIds: [unitId], subUnitIds }
  const valid = assignmentSchema.safeParse(assignment).success

  const checkbox = (id: string, name: string, list: string[], set: (next: string[]) => void) => (
    <label key={id} className="flex min-h-11 items-center gap-2">
      <input
        type="checkbox"
        className="size-5"
        checked={list.includes(id)}
        onChange={(e) => set(e.target.checked ? [...list, id] : list.filter((x) => x !== id))}
      />
      {name}
    </label>
  )

  return (
    <form
      className="flex w-full flex-col gap-3 text-sm"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (valid) props.onSubmit(assignment)
      }}
    >
      <label>
        {t('role')}
        <select value={role} onChange={(e) => setRole(e.target.value as Role)} className={field}>
          {roles.map((r) => (
            <option key={r} value={r}>
              {t(r)}
            </option>
          ))}
        </select>
      </label>
      {(role === 'unitLeader' || role === 'assistantUnitLeader') && (
        <fieldset>
          <legend className="font-semibold">{t('units')}</legend>
          <div className="flex flex-wrap gap-x-5">
            {directory.units.map((u) => checkbox(u.id, u.name, unitIds, setUnitIds))}
          </div>
        </fieldset>
      )}
      {role === 'subUnitLeader' && (
        <>
          <label>
            {t('unit')}
            <select
              value={unitId}
              onChange={(e) => {
                setUnitId(e.target.value)
                setSubUnitIds([])
              }}
              className={field}
            >
              {directory.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset>
            <legend className="font-semibold">{t('subUnits')}</legend>
            <div className="flex flex-wrap gap-x-5">
              {directory.subUnits
                .filter((s) => s.unitId === unitId)
                .map((s) => checkbox(s.id, s.name, subUnitIds, setSubUnitIds))}
            </div>
          </fieldset>
        </>
      )}
      {!valid && <p className="text-muted">{t('chooseScope')}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={!valid} className={buttonPrimary}>
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button type="button" className={buttonSecondary} onClick={props.onCancel}>
            {t('cancel')}
          </button>
        )}
      </div>
    </form>
  )
}

export function AccessManager() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [directory, setDirectory] = useState<Directory | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(
    () =>
      session.status !== 'active' ? undefined : loadDirectory(session).then(setDirectory, () => {
        setMessage('genericError')
      }),
    [session],
  )
  useEffect(() => void reload(), [reload])

  if (session.status !== 'active') return null
  const roles = assignableRoles(session)
  const me = session.identity.uid

  const run = async (action: () => Promise<unknown>, done = () => toast('saved')) => {
    setMessage(null)
    try {
      await action()
      setEditing(null)
      done()
      await reload()
    } catch {
      setMessage('genericError')
    }
  }

  // Only the owner may touch their own record or a group leader's.
  const canEdit = (uid: string, access: Access) => session.isOwner || (uid !== me && roles.includes(access.role))

  const pending = directory?.profiles.filter(
    (p) => !directory.access.has(p.uid) && !directory.ownerIds.has(p.uid) && p.uid !== me,
  )

  return (
    <>
      <PageTitle title={t('manageAccess')} />
      <p role="status" className="mb-3 text-sm font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {!directory ? (
        <Loading />
      ) : (
        <>
          {/* A Chef d'unité adds CPs by invitation: they cannot see who else has signed up. */}
          {(session.isOwner || isManager(session)) && <section className={card}>
            <h2 className="mb-2 font-bold">{t('pendingRequests')}</h2>
            {pending!.length === 0 && <p className="text-sm text-muted">{t('noPending')}</p>}
            {pending!.map((p) => (
                <div key={p.uid} className={row}>
                  <div className="text-sm">
                    <strong className="block">{p.displayName}</strong>
                    <span className="break-all text-muted">{p.email}</span>
                  </div>
                  {editing === p.uid ? (
                    <RoleForm
                      directory={directory}
                      roles={roles}
                      submitLabel={t('approve')}
                      onCancel={() => setEditing(null)}
                      onSubmit={(a) => void run(() => saveAccess(me, p.uid, { ...a, enabled: true }, true))}
                    />
                  ) : (
                    <button type="button" className={buttonSecondary} onClick={() => setEditing(p.uid)}>
                      {t('approve')}
                    </button>
                  )}
                </div>
              ))}
          </section>}

          <section className={card}>
            <h2 className="mb-2 font-bold">{t('leaderAccounts')}</h2>
            <Sections
              list={sections(
                groupingFor(session),
                directory.profiles.filter((p) => directory.access.has(p.uid)),
                (p) => placeOf(directory.access.get(p.uid)!),
                directory,
                { wholeUnit: t('attWholeUnit'), shared: t('secShared') },
              )}
            >
              {(list) => list.map((p) => {
                const access = directory.access.get(p.uid)!
              return (
                <div key={p.uid} className={row}>
                  <div className="text-sm">
                    <strong className="block">{p.displayName}</strong>
                    <span className="text-muted">
                      {t(access.role)} · {scopeText(access, directory, t('wholeGroup'))} ·{' '}
                      {t(access.enabled ? 'active' : 'disabled')}
                    </span>
                  </div>
                  {editing === p.uid ? (
                    <RoleForm
                      directory={directory}
                      roles={roles}
                      initial={access}
                      submitLabel={t('save')}
                      onCancel={() => setEditing(null)}
                      onSubmit={(a) => void run(() => saveAccess(me, p.uid, { ...a, enabled: access.enabled }, false))}
                    />
                  ) : (
                    canEdit(p.uid, access) && (
                      <div className="flex gap-2 text-sm">
                        <button type="button" className={buttonSecondary} onClick={() => setEditing(p.uid)}>
                          {t('edit')}
                        </button>
                        <button
                          type="button"
                          className={buttonSecondary}
                          onClick={async () => {
                            if (access.enabled && !(await ask(`${t('confirmDisable')} ${p.displayName} ?`, { danger: true }))) return
                            void run(() => saveAccess(me, p.uid, { ...access, enabled: !access.enabled }, false))
                          }}
                        >
                          {t(access.enabled ? 'disable' : 'enable')}
                        </button>
                      </div>
                    )
                  )}
                </div>
              )
              })}
            </Sections>
          </section>

          <section className={card}>
            <h2 className="mb-2 font-bold">{t('invitations')}</h2>
            <Sections list={sections(groupingFor(session), directory.invitations, placeOf, directory, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
              {(list) => list.map((i) => (
              <div key={i.email} className={row}>
                <div className="text-sm">
                  <strong className="block break-all">{i.email}</strong>
                  <span className="text-muted">
                    {t(i.role)} · {scopeText(i, directory, t('wholeGroup'))}
                  </span>
                </div>
                {roles.includes(i.role) && (
                  <button type="button" className={buttonSecondary} onClick={() => void ask('', { name: i.email, danger: true }).then((yes) => void (yes && run(() => cancelInvitation(i.email), () => toast('removed', { name: i.email }))))}>
                    {t('cancel')}
                  </button>
                )}
              </div>
              ))}
            </Sections>
            <h3 className="mt-4 text-sm font-semibold">{t('inviteByEmail')}</h3>
            <p className="mb-3 text-sm text-muted">{t('inviteHelp')}</p>
            <label className="mb-3 block text-sm">
              {t('email')}
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            </label>
            <RoleForm
              directory={directory}
              roles={roles}
              submitLabel={t('invite')}
              onSubmit={(a) => {
                if (!/^[^@ ]+@[^@ ]+\.[^@ ]+$/.test(email.trim())) return setMessage('enterEmailFirst')
                void run(async () => {
                  await createInvitation(me, email, a)
                  setEmail('')
                })
              }}
            />
          </section>
        </>
      )}
    </>
  )
}

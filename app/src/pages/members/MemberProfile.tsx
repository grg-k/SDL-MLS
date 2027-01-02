import { toast } from '../../layout/toast'
import { BackLink } from '../../layout/BackLink'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { useConfig } from '../../config/config'
import { isManager } from '../../auth/model'
import { loadMember, loadNotes, loadTransfers, saveNotes, updateMember, type Transfer } from '../../data/members'
import { loadOrg } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { BRANCHES, memberTitle } from '../../members/branches'
import { canCorrectName, canEditUnit, type Member, type Org } from '../../members/model'
import { buttonSecondary, field } from '../AuthScreen'
import { card, PageTitle } from '../Page'
import { MemberAttendance } from '../attendance/MemberAttendance'
import { MemberProgression } from '../progression/MemberProgression'
import { MemberForm } from './MemberForm'
import { SexIcon } from './SexIcon'
import { Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

interface Loaded {
  org: Org
  member: Member
  editable: boolean
  notes: string
  transfers: Transfer[]
}

export function MemberProfile() {
  const { memberId = '' } = useParams()
  const { session } = useAuth()
  const { language, t } = useI18n()
  const { features } = useConfig()
  const [data, setData] = useState<Loaded | 'missing' | null>(null)
  const [editing, setEditing] = useState(false)
  const [notes, setNotes] = useState('')
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      const [org, member] = await Promise.all([loadOrg(session), loadMember(memberId)])
      if (!member) return setData('missing')
      // Notes and history are only asked for when the role may read them.
      const editable = canEditUnit(session, member.unitId)
      const [text, transfers] = editable ? await Promise.all([loadNotes(memberId), loadTransfers(memberId)]) : ['', []]
      setNotes(text)
      setData({ org, member, editable, notes: text, transfers })
    } catch {
      // Outside this person's scope: same answer as a missing record.
      setData('missing')
    }
  }, [session, memberId])
  useEffect(() => void reload(), [reload])

  if (session.status !== 'active') return null
  if (data === null) return <Loading />
  if (data === 'missing') return <PageTitle title={t('pageNotFound')} />

  const { org, member, editable, transfers } = data
  const uid = session.identity.uid
  const unit = (id: string) => org.units.find((u) => u.id === id)?.name ?? '—'
  const subUnit = (id: string | null) => org.subUnits.find((s) => s.id === id)?.name ?? '—'

  const run = async (action: () => Promise<unknown>) => {
    setMessage(null)
    try {
      await action()
      setEditing(false)
      toast('saved')
      await reload()
    } catch {
      setMessage('genericError')
    }
  }

  return (
    <>
      <BackLink to="/members">
        ← {t('mbrBack')}
      </BackLink>
      <PageTitle title={`${member.firstName} ${member.lastName}`} />
      {(() => {
        const own = org.units.find((u) => u.id === member.unitId)
        return (
          own && (
            <p className="-mt-4 mb-4 flex items-center gap-2 text-sm font-semibold">
              {memberTitle(own)}
              {org.units.length > 1 && <SexIcon sex={own.sex} />}
            </p>
          )
        )
      })()}
      <p role="status" className="mb-2 text-sm font-semibold empty:hidden">
        {message && t(message)}
      </p>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-start lg:gap-4">
      <div>
      <section className={card}>
        <h2 className="mb-3 text-base font-bold">{t('mbrProfile')}</h2>
        {editing ? (
          <>
            {(editable || isManager(session)) && <p className="mb-3 text-muted">{t('mbrTransferNote')}</p>}
            <MemberForm
              org={org}
              allowed={(id) =>
                (isManager(session) || canEditUnit(session, id)) &&
                (isManager(session) || org.units.find((u) => u.id === id)?.sex === org.units.find((u) => u.id === member.unitId)?.sex)
              }
              only={editable ? undefined : isManager(session) ? 'placement' : 'name'}
              initial={member}
              onCancel={() => setEditing(false)}
              onSubmit={async (after) => {
                const sexOf = (id: string) => org.units.find((u) => u.id === id)?.sex
                if (sexOf(after.unitId) !== sexOf(member.unitId) && !(await ask(t('mbrConfirmCross')))) return
                void run(() => updateMember(uid, member, after))
              }}
            />
          </>
        ) : (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-muted">{t('unit')}</dt>
              <dd>{unit(member.unitId)}</dd>
              <dt className="text-muted">
                {(() => {
                  const branch = org.units.find((u) => u.id === member.unitId)?.type
                  return branch ? BRANCHES[branch].subUnit : t('subUnits')
                })()}
              </dt>
              <dd>{subUnit(member.subUnitId)}</dd>
              <dt className="text-muted">{t('mbrStatus')}</dt>
              <dd>{t(member.archived ? 'mbrArchived' : 'active')}</dd>
              <dt className="text-muted">{t('mbrJoined')}</dt>
              <dd>{member.joinedAt ? new Date(`${member.joinedAt}T12:00:00`).toLocaleDateString(dateLocale(language)) : '—'}</dd>
            </dl>
            {(editable || (isManager(session) && !member.archived) || canCorrectName(session, member)) && (
              <div className="mt-4 flex gap-2">
                <button type="button" className={buttonSecondary} onClick={() => setEditing(true)}>
                  {t(editable ? 'edit' : isManager(session) ? 'mbrMove' : 'mbrCorrect')}
                </button>
                {editable && <button
                  type="button"
                  className={buttonSecondary}
                  onClick={async () => {
                    if (!member.archived && !(await ask(t('mbrConfirmArchive')))) return
                    void run(() => updateMember(uid, member, { ...member, active: member.archived }))
                  }}
                >
                  {t(member.archived ? 'mbrRestore' : 'mbrArchive')}
                </button>}
              </div>
            )}
          </>
        )}
      </section>

      {editable && (
        <>
          <section className={card}>
            <h2 className="mb-1 text-base font-bold">{t('mbrNotes')}</h2>
            <p className="mb-2 text-muted">{t('mbrNotesWarning')}</p>
            <textarea aria-label={t('mbrNotes')} className={`${field} min-h-24 py-2`} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            <button type="button" className={`${buttonSecondary} mt-2`} disabled={notes === data.notes} onClick={() => void run(() => saveNotes(uid, member.id, notes))}>
              {t('save')}
            </button>
          </section>
          <section className={card}>
            <h2 className="mb-2 text-base font-bold">{t('mbrTransfers')}</h2>
            {transfers.length === 0 ? (
              <p className="text-muted">{t('mbrNoTransfers')}</p>
            ) : (
              <ul>
                {transfers.map((x) => (
                  <li key={x.id} className="border-t border-line py-2">
                    {x.date?.toLocaleDateString(dateLocale(language))} : {unit(x.fromUnitId)} ({subUnit(x.fromSubUnitId)}) → {unit(x.toUnitId)} ({subUnit(x.toSubUnitId)})
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      </div>
      <div>
        {features.attendance && <MemberAttendance memberId={member.id} />}
        {features.progression && (
          <MemberProgression member={member} branch={org.units.find((u) => u.id === member.unitId)?.type} editable={editable} />
        )}
      </div>
      </div>
    </>
  )
}

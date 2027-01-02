import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { today } from '../attendance/model'
import { useConfig } from '../config/config'
import { watchActivities, type Activity } from '../data/activities'
import { useAuth } from '../auth/context'
import { isManager, ledUnits, leadsUnits } from '../auth/model'
import {
  countAcks, dayAfter, isCurrent, lastDay, newAnnouncementId, PRIORITIES, removeAnnouncement, saveAnnouncement, watchAnnouncements, type Announcement, type Priority,
} from '../data/announcements'
import { ImageError } from '../data/assets'
import { loadOrg } from '../data/org'
import { removePicture, uploadPicture, usePicture } from '../data/pictures'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import type { Org } from '../members/model'
import { AnnouncementCard } from './AnnouncementCard'
import { buttonPrimary, buttonSecondary, field } from './AuthScreen'
import { RecordForm } from './events/fields'
import type { Active } from './events/shared'
import { fill } from './inventory/format'
import { useAction, useDay } from './inventory/LoanPanel'
import { card, PageTitle } from './Page'
import { AudiencePicker, nobody } from './calendar/Audience'
import { Loading } from '../layout/States'
import { confirmDelete } from '../layout/toast'

const PRIORITY_KEYS: Record<Priority, MessageKey> = { normal: 'annNormal', important: 'annImportant', urgent: 'annUrgent' }
const DURATIONS = [[1, 'annDay1'], [3, 'annDays3'], [7, 'annWeek1'], [14, 'annWeeks2'], [30, 'annMonth1']] as const
/** The activities a CP can open. */
const PATROL_TYPES = ['camp-patrouille', 'journee-patrouille']
const localDay = (time: number) => new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 10)

/** A unit's chiefs write to their own units; the Chef de Groupe to anyone but CPs. */
const blank = (session: Active): Announcement => ({
  id: newAnnouncementId(), title: '', message: '', priority: 'normal', category: '', pinned: false, needsAck: false, picture: '', link: '',
  publishAt: Date.now(), expiresOn: dayAfter(Date.now(), 7), everyone: !leadsUnits(session), unitIds: ledUnits(session).slice(0, 1), roles: [], forCps: leadsUnits(session), target: '',
  authorUid: session.identity.uid, authorRole: session.access?.role, authorName: '',
})

/** The page an announcement takes its reader to: only ones the people it is for can open. */
function TargetSelect({ session, announcement: a, onChange }: { session: Active; announcement: Announcement; onChange: (target: string) => void }) {
  const { language, t } = useI18n()
  const { labels } = useConfig().navigation
  const [activities, setActivities] = useState<Activity[]>([])
  useEffect(() => watchActivities(session, setActivities, () => {}), [session])
  const toCps = leadsUnits(session)
  const open = activities.filter(
    (x) =>
      !x.archived &&
      x.toDate >= today() &&
      (toCps ? PATROL_TYPES.includes(x.typeId) && a.unitIds.includes(x.unitId ?? '') : x.unitId === null || (!a.everyone && a.unitIds.includes(x.unitId))),
  )
  const pages = [
    ...(['attendance', 'inventory', 'calendar', 'progression'] as const).map((id) => ({ to: `/${id}`, name: labels[id][language] })),
    ...(toCps ? [] : [{ to: '/inventory?tab=borrow', name: t('navBorrow') }]),
    ...open.map((x) => ({ to: `/events/${x.id}`, name: `${labels.events[language]} : ${x.title}` })),
  ]
  return (
    <label className="sm:col-span-2">
      {t('annTarget')}
      <select className={field} value={a.target ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('annNoTarget')}</option>
        {pages.map((p) => (
          <option key={p.to} value={p.to}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Form({ session, org, initial, onDone }: { session: Active; org: Org; initial: Announcement; onDone: () => void }) {
  const { t } = useI18n()
  const [a, setA] = useState(initial)
  const [consent, setConsent] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const { busy, error, run } = useAction()
  const picture = usePicture(a.picture || undefined)
  const day = useDay()
  // 0 when it was given a day that none of the choices lands on.
  const lasts = DURATIONS.find(([days]) => dayAfter(a.publishAt, days) === lastDay(a))?.[0] ?? 0
  const set = (part: Partial<Announcement>) => {
    setProblem(null)
    setA((x) => ({ ...x, ...part }))
  }
  const upload = (file: File | undefined) => {
    if (!file) return
    if (!consent) return setProblem('annConsentNeeded')
    void run(() =>
      uploadPicture(session.identity.uid, file, consent).then(
        (id) => set({ picture: id }),
        (e) => (e instanceof ImageError ? setProblem('annBadPicture') : Promise.reject(e)),
      ),
    )
  }
  const save = async () => {
    if (nobody(a)) return setProblem('calAudience')
    if (a.expiresOn && a.expiresOn < localDay(a.publishAt)) return setProblem('calBadDates')
    if (!(await run(() => saveAnnouncement(session.identity.uid, { ...a, title: a.message.trim().slice(0, 80), forCps: leadsUnits(session) || a.forCps })))) return
    // The picture it no longer shows is not kept.
    if (initial.picture && initial.picture !== a.picture) void removePicture(initial.picture).catch(() => {})
    onDone()
  }
  return (
    <RecordForm busy={busy} error={error} problem={problem} onSubmit={() => void save()} onCancel={onDone}>
      <label className="sm:col-span-2">
        {t('annMessage')}
        <textarea required rows={4} maxLength={2000} className={field} value={a.message} onChange={(e) => set({ message: e.target.value })} />
      </label>
      {leadsUnits(session) ? (
        <fieldset className="flex flex-wrap gap-x-5 sm:col-span-2">
          <legend className="font-semibold">{t('annForCpsOf')}</legend>
          {org.units
            .filter((u) => u.active && ledUnits(session).includes(u.id))
            .map((u) => (
              <label key={u.id} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={a.unitIds.includes(u.id)}
                  onChange={(e) => set({ unitIds: e.target.checked ? [...a.unitIds, u.id] : a.unitIds.filter((x) => x !== u.id) })}
                />
                {u.name}
              </label>
            ))}
        </fieldset>
      ) : (
        <AudiencePicker value={a} units={org.units.filter((u) => u.active)} leadersOnly onChange={set} />
      )}
      <TargetSelect session={session} announcement={a} onChange={(target) => set({ target })} />
      <label>
        {t('annPriority')}
        <select className={field} value={a.priority} onChange={(e) => set({ priority: e.target.value as Priority })}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {t(PRIORITY_KEYS[p])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('annLasts')}
        <select className={field} value={lasts} onChange={(e) => set({ expiresOn: dayAfter(a.publishAt, Number(e.target.value)) })}>
          {lasts === 0 && <option value={0}>{fill(t('annUntil'), { date: day(lastDay(a)) })}</option>}
          {DURATIONS.map(([days, key]) => (
            <option key={days} value={days}>
              {t(key)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5" checked={a.needsAck} onChange={(e) => set({ needsAck: e.target.checked })} />
        {t('annNeedsAck')}
      </label>
      <details className="sm:col-span-2">
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">{t('moreOptions')}</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('annPublish')}
            <input
              type="date"
              className={field}
              value={localDay(a.publishAt)}
              onChange={(e) => {
                if (!e.target.value) return
                const publishAt = e.target.value === localDay(Date.now()) ? Date.now() : new Date(`${e.target.value}T00:00`).getTime()
                // The chosen length of time moves with the day.
                set({ publishAt, expiresOn: lasts ? dayAfter(publishAt, lasts) : a.expiresOn })
              }}
            />
          </label>
          <label>
            {t('annLink')}
            <input type="url" maxLength={500} pattern="https://.*" className={field} value={a.link} onChange={(e) => set({ link: e.target.value.trim() })} />
          </label>
          <div className="sm:col-span-2">
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5 shrink-0" checked={consent} onChange={(e) => { setProblem(null); setConsent(e.target.checked) }} />
              {t('annConsent')}
            </label>
            <label>
              {t('annPicture')}
              <input type="file" accept="image/png,image/jpeg,image/webp" className={`${field} py-2`} disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
            </label>
            {picture && (
              <div className="mt-2 flex items-center gap-3">
                <img src={picture} alt="" className="h-20 rounded-lg" />
                <button type="button" className={buttonSecondary} onClick={() => set({ picture: '' })}>
                  {t('annRemovePicture')}
                </button>
              </div>
            )}
          </div>
        </div>
      </details>
    </RecordForm>
  )
}

function Acks({ id }: { id: string }) {
  const { t } = useI18n()
  const [n, setN] = useState<number | null>(null)
  useEffect(() => void countAcks(id).then(setN, () => {}), [id])
  return n === null ? null : <span className="text-muted">{fill(t('annAckCount'), { n: String(n) })}</span>
}

export function Announcements() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const [list, setList] = useState<Announcement[] | null>(null)
  const [org, setOrg] = useState<Org>({ units: [], subUnits: [] })
  const [editing, setEditing] = useState<Announcement | null>(() => (params.get('new') === '1' && session.status === 'active' && (isManager(session) || leadsUnits(session)) ? blank(session) : null))
  const [archive, setArchive] = useState(false)
  const [failed, setFailed] = useState(false)
  const { run } = useAction()

  useEffect(() => {
    if (session.status !== 'active') return
    void loadOrg(session).then(setOrg, () => {})
    return watchAnnouncements(session, setList, () => setFailed(true))
  }, [session])

  if (session.status !== 'active') return null
  const manager = isManager(session)
  const writer = manager || leadsUnits(session)
  /** Mirrors the rules: the Chef de Groupe edits their own kind, chiefs what is only for their units. */
  const mayEdit = (a: Announcement) =>
    manager
      ? !a.forCps && !a.roles.includes('subUnitLeader')
      : leadsUnits(session) && !a.everyone && a.roles.length === 0 && a.unitIds.length > 0 && a.unitIds.every((u) => ledUnits(session).includes(u))
  const day = today()
  const shown = list?.filter((a) => (archive ? lastDay(a) < day : isCurrent(a, day) || (mayEdit(a) && a.publishAt > Date.now()))) ?? []
  const done = () => {
    setEditing(null)
    if (params.has('new')) setParams({}, { replace: true })
  }

  return (
    <>
      <PageTitle title={t('annTitle')} />
      <div className="tabs mb-4">
        {[false, true].map((old) => (
          <button key={String(old)} type="button" aria-pressed={archive === old} className={`tab ${archive === old ? 'tab-on' : ''}`} onClick={() => setArchive(old)}>
            {t(old ? 'annArchive' : 'annCurrent')}
          </button>
        ))}
        {writer && !editing && (
          <button type="button" className={`${buttonPrimary} ml-auto`} onClick={() => setEditing(blank(session))}>
            + {t('annNew')}
          </button>
        )}
      </div>
      {writer && editing && <Form key={editing.id} session={session} org={org} initial={editing} onDone={done} />}
      {failed && <p role="alert">{t('genericError')}</p>}
      {!list && !failed && <Loading />}
      {list && shown.length === 0 && <p className={card}>{t('annNone')}</p>}
      <div className="grid gap-3">
        {shown.map((a) => (
          <AnnouncementCard key={a.id} a={a} full>
            {a.publishAt > Date.now() && <span className="font-semibold text-muted">{t('annScheduled')}</span>}
            {mayEdit(a) && (
              <>
                {a.needsAck && <Acks id={a.id} />}
                <button type="button" className="min-h-11 font-semibold text-primary" onClick={() => setEditing(a)}>
                  {t('edit')}
                </button>
                <button type="button" className="min-h-11 font-semibold text-negative" onClick={() => confirmDelete(a.title, run, () => removeAnnouncement(a.id))}>
                  {t('actRemove')}
                </button>
              </>
            )}
          </AnnouncementCard>
        ))}
      </div>
    </>
  )
}

import { doc, getDoc } from 'firebase/firestore'
import { useState, type FormEvent } from 'react'
import {
  CORE_SECTIONS, isDriveUrl, isLive, PATROL_TYPES, SECTION_KEYS, SECTIONS, STATUS_KEYS,
} from '../../activities/model'
import { useTypes } from '../../activities/useKinds'
import { useConfig } from '../../config/config'
import { lineId, setActivityState, setArchived, setReady, setRemarks, updateDetails, type Activity } from '../../data/activities'
import { loansPath, needsPath, releaseHold } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { card } from '../Page'
import { leadsActivity, preparesActivity, visibleSections, type Active } from './shared'
import { TypeOptions } from './TypeOptions'
import { ask } from '../../layout/Confirm'

/** True while something is reserved, asked for or out for this activity: those keep the old dates. */
async function holdsEquipment(activity: Activity) {
  const read = (path: string, id: string) => getDoc(doc(db, path, id)).then((d) => d.data()?.state as string | undefined, () => undefined)
  const states = await Promise.all(
    activity.lines.map(async (line) => {
      const id = lineId(activity, line)
      const [loan, need] = await Promise.all([read(loansPath, id), read(needsPath, id)])
      return need === 'open' || ['offered', 'reserved', 'open', 'partial'].includes(loan ?? '')
    }),
  )
  return states.includes(true)
}

function EditForm({ activity, onDone }: { activity: Activity; onDone: () => void }) {
  const { t } = useI18n()
  const types = useTypes()
  const [form, setForm] = useState({
    title: activity.title, typeId: activity.typeId, fromDate: activity.fromDate, toDate: activity.toDate, place: activity.place,
    capacity: activity.capacity, driveUrl: activity.driveUrl, leads: activity.leads, sections: activity.sections,
    startTime: activity.startTime ?? '', endTime: activity.endTime ?? '',
  })
  const [problem, setProblem] = useState<'wsBadLink' | 'wsDatesHeld' | null>(null)
  const { busy, error, run } = useAction()
  const set = (part: Partial<typeof form>) => setForm((f) => ({ ...f, ...part }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setProblem(null)
    const driveUrl = form.driveUrl.trim()
    if (driveUrl && !isDriveUrl(driveUrl)) return setProblem('wsBadLink')
    const moved = form.fromDate !== activity.fromDate || form.toDate !== activity.toDate
    if (moved && activity.unitId !== null && (await holdsEquipment(activity))) return setProblem('wsDatesHeld')
    if (await run(() => updateDetails(activity.id, { ...form, title: form.title.trim(), place: form.place.trim(), leads: form.leads.trim(), driveUrl }))) onDone()
  }

  return (
    <form onSubmit={(e) => void submit(e)} className={`${card} grid gap-3 sm:grid-cols-2`}>
      <label>
        {t('actTitle')}
        <input required maxLength={80} className={field} value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        {t('plnType')}
        <select className={field} value={form.typeId} onChange={(e) => set({ typeId: e.target.value })}>
          {/* A patrouille's camp or day stays one, and nothing else becomes one. */}
          <TypeOptions types={types.filter((x) => PATROL_TYPES.includes(x.id) === PATROL_TYPES.includes(activity.typeId))} current={activity.typeId} />
        </select>
      </label>
      <label>
        {t('invFromDate')}
        <input required type="date" className={field} value={form.fromDate} onChange={(e) => set({ fromDate: e.target.value, ...(e.target.value > form.toDate && { toDate: e.target.value }) })} />
      </label>
      <label>
        {t('invToDate')}
        <input required type="date" min={form.fromDate} className={field} value={form.toDate} onChange={(e) => set({ toDate: e.target.value })} />
      </label>
      <label>
        {t('actStartTime')}
        <input type="time" className={field} value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} />
      </label>
      <label>
        {t('actEndTime')}
        <input type="time" className={field} value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} />
      </label>
      <label>
        {t('actPlace')}
        <input maxLength={80} className={field} value={form.place} onChange={(e) => set({ place: e.target.value })} />
      </label>
      <label>
        {t('wsLeads')}
        <input maxLength={120} className={field} value={form.leads} onChange={(e) => set({ leads: e.target.value })} />
      </label>
      <label>
        {t('actCapacity')} ({t('invOptional')})
        <input type="number" min={Math.max(1, activity.count)} max={1000} step={1} className={field} value={form.capacity ?? ''} onChange={(e) => set({ capacity: e.target.value ? Number(e.target.value) : null })} />
      </label>
      <label>
        {t('wsDriveFolder')}
        <input type="url" maxLength={500} className={field} placeholder="https://drive.google.com/…" value={form.driveUrl} onChange={(e) => set({ driveUrl: e.target.value })} />
      </label>
      <fieldset className="flex flex-wrap gap-x-4 sm:col-span-2">
        <legend className="text-muted">{t('wsSections')}</legend>
        {SECTIONS.filter((s) => !CORE_SECTIONS.includes(s)).map((s) => (
          <label key={s} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={form.sections.includes(s)}
              onChange={(e) => set({ sections: e.target.checked ? [...form.sections, s] : form.sections.filter((x) => x !== s) })}
            />
            {t(SECTION_KEYS[s])}
          </label>
        ))}
      </fieldset>
      <Refusal error={error} />
      <p role="alert" className="font-semibold text-negative empty:hidden sm:col-span-2">
        {problem && t(problem)}
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy || !form.title.trim()}>
          {t('save')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

/** The maîtrise writes; the patrouille's CP reads. */
function Remarks({ activity, writes }: { activity: Activity; writes: boolean }) {
  const { t } = useI18n()
  const saved = activity.remarks ?? ''
  const [text, setText] = useState(saved)
  const { busy, error, run } = useAction()
  if (!writes && !saved) return null
  return (
    <section className={card}>
      {writes ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => setRemarks(activity.id, text.trim()))
          }}
        >
          <label className="block text-base font-bold">
            {t('wsRemarks')}
            <textarea className={`${field} py-2 font-normal`} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <button type="submit" className={`${buttonSecondary} mt-2`} disabled={busy || text.trim() === saved}>
            {t('save')}
          </button>
          <Refusal error={error} />
        </form>
      ) : (
        <>
          <h2 className="mb-2 text-base font-bold">{t('wsRemarks')}</h2>
          <p className="whitespace-pre-line">{saved}</p>
        </>
      )}
    </section>
  )
}

export function Overview({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const { features } = useConfig()
  const { busy, error, run } = useAction()
  const [editing, setEditing] = useState(false)
  const leads = leadsActivity(session, activity)
  const prepares = preparesActivity(session, activity)
  const live = isLive(activity.state)
  const sections = visibleSections(session, activity, features.inventory).filter((s) => s !== 'bilan')

  // The state only changes once everything unused has really been freed.
  const end = async (state: 'completed' | 'cancelled') => {
    if (state === 'cancelled' && !(await ask(t('actConfirmCancel'), { danger: true }))) return
    await run(async () => {
      if (features.inventory && activity.unitId !== null) for (const line of activity.lines) await releaseHold(db, lineId(activity, line))
      await setActivityState(activity.id, state)
    })
  }

  if (editing) return <EditForm activity={activity} onDone={() => setEditing(false)} />

  return (
    <>
      {PATROL_TYPES.includes(activity.typeId) && <Remarks key={activity.id} activity={activity} writes={leads} />}
      <section className={card}>
        <h2 className="mb-2 text-base font-bold">{t('wsPreparation')}</h2>
        <ul>
          {sections.map((s) => {
            const ready = activity.ready.includes(s)
            return (
              <li key={s} className="flex flex-wrap items-center gap-2 border-t border-line py-1">
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={ready} disabled={!prepares || !live || busy} onChange={() => void run(() => setReady(activity.id, s, !ready))} />
                  <span className="sr-only">{t('wsReady')} : </span>
                  <span className={ready ? 'font-semibold text-positive' : 'font-semibold'}>{t(SECTION_KEYS[s])}</span>
                </label>
              </li>
            )
          })}
        </ul>
        {live && prepares && <p className="mt-2 text-muted">{t('wsReadyHint')}</p>}
      </section>
      <section className={card}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
          <dt className="text-muted">{t('wsLeads')}</dt>
          <dd>{activity.leads || '—'}</dd>
        </dl>
        <Refusal error={error} />
        {leads && (
          <div className="mt-4 flex flex-wrap items-end gap-2">
            <button type="button" className={buttonSecondary} onClick={() => setEditing(true)}>
              {t('edit')}
            </button>
            {live ? (
              <>
                <label>
                  {t('mbrStatus')}
                  <select className={field} disabled={busy} value={activity.state} onChange={(e) => void run(() => setActivityState(activity.id, e.target.value as Activity['state']))}>
                    {(['draft', 'preparation', 'scheduled'] as const).map((s) => (
                      <option key={s} value={s}>
                        {t(STATUS_KEYS[s])}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void end('completed')}>
                  {t('actDone')}
                </button>
                <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void end('cancelled')}>
                  {t('actCancel')}
                </button>
              </>
            ) : (
              <>
                <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => setActivityState(activity.id, 'preparation'))}>
                  {t('wsReopen')}
                </button>
                <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => setArchived(activity.id, !activity.archived))}>
                  {t(activity.archived ? 'wsUnarchive' : 'wsArchive')}
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </>
  )
}

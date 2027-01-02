import { useEffect, useState } from 'react'
import { SECTION_KEYS, SECTIONS, type Section } from '../../activities/model'
import { today } from '../../attendance/model'
import type { Activity } from '../../data/activities'
import { loadDirectory, publishMe, removeRecord, saveRecord, setTaskDone, type Person, type Task } from '../../data/children'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction, useDay } from '../inventory/LoanPanel'
import { card } from '../Page'
import { RecordForm } from './fields'
import { preparesActivity, type Active } from './shared'
import { useList } from './useRecords'
import { Failure, Loading } from '../../layout/States'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'

type Draft = Omit<Task, 'id'> & { id?: string }
const EMPTY: Draft = { title: '', assigneeUid: null, assigneeName: '', deadline: null, done: false, section: null }

export function Tasks({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const day = useDay()
  const { list, failed } = useList(activity.id, 'tasks')
  const [people, setPeople] = useState<Person[]>([])
  const [editing, setEditing] = useState<Draft | null>(null)
  const { busy, error, run } = useAction()
  const uid = session.identity.uid
  const prepares = preparesActivity(session, activity)
  const set = (part: Partial<Draft>) => setEditing((d) => d && { ...d, ...part })

  useEffect(() => {
    void publishMe(session)
      .catch(() => {})
      .then(() => loadDirectory())
      .then(setPeople, () => {})
  }, [session])

  if (failed) return <Failure />
  if (!list) return <Loading />

  // Those who can see the activity: its unit's leaders, and the group's.
  const assignable = people.filter((p) => !activity.unitId || p.unitIds.length === 0 || p.unitIds.includes(activity.unitId))
  const tasks = [...list].sort((a, b) => Number(a.done) - Number(b.done) || (a.deadline ?? '9').localeCompare(b.deadline ?? '9'))
  const save = async (d: Draft) => {
    if (await run(() => saveRecord(uid, activity.id, 'tasks', { ...d, title: d.title.trim() }))) setEditing(null)
  }

  return (
    <>
      {editing ? (
        <RecordForm busy={busy} error={error} onSubmit={() => void save(editing)} onCancel={() => setEditing(null)}>
          <label className="sm:col-span-2">
            {t('actTitle')}
            <input required maxLength={120} className={field} value={editing.title} onChange={(e) => set({ title: e.target.value })} />
          </label>
          <label>
            {t('tskAssignee')}
            <select
              className={field}
              value={editing.assigneeUid ?? ''}
              onChange={(e) => {
                const person = people.find((p) => p.uid === e.target.value)
                set({ assigneeUid: person?.uid ?? null, assigneeName: person?.name ?? '' })
              }}
            >
              <option value="">—</option>
              {editing.assigneeUid && !assignable.some((p) => p.uid === editing.assigneeUid) && <option value={editing.assigneeUid}>{editing.assigneeName}</option>}
              {assignable.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('tskDeadline')}
            <input type="date" className={field} value={editing.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value || null })} />
          </label>
          <label>
            {t('docSection')} ({t('invOptional')})
            <select className={field} value={editing.section ?? ''} onChange={(e) => set({ section: e.target.value || null })}>
              <option value="">—</option>
              {SECTIONS.filter((s) => s !== 'tasks').map((s) => (
                <option key={s} value={s}>
                  {t(SECTION_KEYS[s])}
                </option>
              ))}
            </select>
          </label>
        </RecordForm>
      ) : (
        prepares && (
          <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setEditing(EMPTY)}>
            {t('tskAdd')}
          </button>
        )
      )}
      <Refusal error={editing ? null : error} />
      <section className={card}>
        {tasks.length === 0 && <p className="text-muted">{t('tskNone')}</p>}
        <ul>
          {tasks.map((task) => {
            const late = !task.done && task.deadline !== null && task.deadline < today()
            return (
              <SwipeRow key={task.id} name={task.title} disabled={busy} onEdit={prepares && !editing ? () => setEditing(task) : undefined} onRemove={prepares && !editing ? () => confirmDelete(task.title, run, () => removeRecord(activity.id, 'tasks', task.id), () => saveRecord(uid, activity.id, 'tasks', task)) : undefined} className="flex flex-wrap items-center gap-2 py-2">
                <label className="mr-auto flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={task.done}
                    disabled={busy || !(prepares || task.assigneeUid === uid)}
                    onChange={() => void run(() => setTaskDone(uid, activity.id, task.id, !task.done))}
                  />
                  <span>
                    <strong className={task.done ? 'text-muted line-through' : ''}>{task.title}</strong>
                    <span className={`block ${late ? 'font-semibold text-negative' : 'text-muted'}`}>
                      {[task.assigneeName, task.deadline && day(task.deadline), late && t('tskLate'), task.section && SECTION_KEYS[task.section as Section] && t(SECTION_KEYS[task.section as Section])]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </label>
                {prepares && !editing && (
                  <>
                    <button type="button" className={`pointer-coarse:hidden ${buttonSecondary}`} onClick={() => setEditing(task)}>
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      className="pointer-coarse:hidden btn-danger"
                      disabled={busy}
                      onClick={() => confirmDelete(task.title, run, () => removeRecord(activity.id, 'tasks', task.id), () => saveRecord(uid, activity.id, 'tasks', task))}
                    >
                      {t('actRemove')}
                    </button>
                  </>
                )}
              </SwipeRow>
            )
          })}
        </ul>
      </section>
    </>
  )
}

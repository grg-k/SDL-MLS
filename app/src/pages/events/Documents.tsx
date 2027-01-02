import { useEffect, useState, type FormEvent } from 'react'
import { DOCUMENT_CATEGORIES, DOCUMENT_KEYS, isDriveUrl, SECTION_KEYS, SECTIONS, type DocumentCategory, type Section } from '../../activities/model'
import type { Activity } from '../../data/activities'
import { removeDocument, saveDocument, watchDocuments, type DriveDocument } from '../../data/documents'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { card } from '../Page'
import { preparesActivity, type Active } from './shared'
import { Failure, Loading } from '../../layout/States'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'

type Draft = Omit<DriveDocument, 'id'> & { id?: string }
const EMPTY: Draft = { title: '', url: '', category: 'other', section: null, note: '' }

function DocumentForm({ uid, activityId, initial, onDone }: { uid: string; activityId: string; initial: Draft; onDone: () => void }) {
  const { t } = useI18n()
  const [form, setForm] = useState(initial)
  const [badLink, setBadLink] = useState(false)
  const { busy, error, run } = useAction()
  const set = (part: Partial<Draft>) => setForm((f) => ({ ...f, ...part }))
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ok = isDriveUrl(form.url.trim())
    setBadLink(!ok)
    if (ok && (await run(() => saveDocument(uid, activityId, form)))) onDone()
  }
  return (
    <form onSubmit={(e) => void submit(e)} className={`${card} grid gap-3 sm:grid-cols-2`}>
      <label>
        {t('actTitle')}
        <input required maxLength={80} className={field} value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        {t('docLink')}
        <input required type="url" maxLength={500} className={field} placeholder="https://drive.google.com/…" value={form.url} onChange={(e) => set({ url: e.target.value })} />
      </label>
      <label>
        {t('plnCategory')}
        <select className={field} value={form.category} onChange={(e) => set({ category: e.target.value as DocumentCategory })}>
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(DOCUMENT_KEYS[c])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('docSection')} ({t('invOptional')})
        <select className={field} value={form.section ?? ''} onChange={(e) => set({ section: (e.target.value || null) as DriveDocument['section'] })}>
          <option value="">—</option>
          {SECTIONS.filter((s) => s !== 'documents').map((s) => (
            <option key={s} value={s}>
              {t(SECTION_KEYS[s])}
            </option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        {t('docNote')} ({t('invOptional')})
        <input maxLength={300} className={field} value={form.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <Refusal error={error} />
      <p role="alert" className="font-semibold text-negative empty:hidden sm:col-span-2">
        {badLink && t('wsBadLink')}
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

export function Documents({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const [list, setList] = useState<DriveDocument[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<Draft | null>(null)
  const { busy, error, run } = useAction()
  const prepares = preparesActivity(session, activity)

  useEffect(() => watchDocuments(activity.id, setList, () => setFailed(true)), [activity.id])

  if (failed) return <Failure />
  if (!list) return <Loading />

  return (
    <>
      <p className="mb-3 text-sm text-muted">{t('docSharing')}</p>
      {editing ? (
        <DocumentForm uid={session.identity.uid} activityId={activity.id} initial={editing} onDone={() => setEditing(null)} />
      ) : (
        prepares && (
          <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setEditing(EMPTY)}>
            {t('docAdd')}
          </button>
        )
      )}
      <Refusal error={error} />
      {list.length === 0 && <p className={card}>{t('docNone')}</p>}
      {DOCUMENT_CATEGORIES.map((category) => {
        const documents = list.filter((d) => d.category === category)
        if (documents.length === 0) return null
        return (
          <section key={category} className={card}>
            <h2 className="mb-1 text-base font-bold">{t(DOCUMENT_KEYS[category])}</h2>
            <ul>
              {documents.map((d) => (
                <SwipeRow key={d.id} name={d.title} disabled={busy} onEdit={prepares ? () => setEditing(d) : undefined} onRemove={prepares ? () => confirmDelete(d.title, run, () => removeDocument(activity.id, d.id), () => saveDocument(session.identity.uid, activity.id, d)) : undefined} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">
                    {isDriveUrl(d.url) ? (
                      <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
                        {d.title}
                      </a>
                    ) : (
                      <span className="font-semibold">{d.title}</span>
                    )}
                    <span className="block text-muted">
                      {[d.section && SECTION_KEYS[d.section as Section] && t(SECTION_KEYS[d.section as Section]), d.reused && t('docReused'), d.note].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {prepares && (
                    <>
                      <button type="button" className={`pointer-coarse:hidden ${buttonSecondary}`} onClick={() => setEditing(d)}>
                        {t('edit')}
                      </button>
                      <button
                        type="button"
                        className="pointer-coarse:hidden btn-danger"
                        disabled={busy}
                        onClick={() => confirmDelete(d.title, run, () => removeDocument(activity.id, d.id), () => saveDocument(session.identity.uid, activity.id, d))}
                      >
                        {t('actRemove')}
                      </button>
                    </>
                  )}
                </SwipeRow>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}

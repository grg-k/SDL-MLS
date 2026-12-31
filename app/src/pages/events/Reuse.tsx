import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Activity } from '../../data/activities'
import { loadBilan, saveTemplate, type Bilan } from '../../data/children'
import { PARTS, readContent } from '../../data/duplicate'
import { db } from '../../firebase/app'
import { doc, getDoc } from 'firebase/firestore'
import { GROUP_ID } from '../../auth/model'
import { useI18n } from '../../i18n/i18n'
import { buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { card } from '../Page'
import type { Active } from './shared'

/** Where this one was copied from, and what was learnt that time. */
export function Source({ activity }: { activity: Activity }) {
  const { t } = useI18n()
  const [title, setTitle] = useState('')
  const [bilan, setBilan] = useState<Bilan | null>(null)
  const id = activity.sourceId

  useEffect(() => {
    setTitle('')
    setBilan(null)
    if (!id) return
    getDoc(doc(db, `groups/${GROUP_ID}/activities/${id}`)).then((d) => setTitle((d.data()?.title as string | undefined) ?? ''), () => {})
    loadBilan(id).then(setBilan, () => {})
  }, [id])

  if (!title) return null
  return (
    <section className={card}>
      <p>
        {t('dupFrom')}{' '}
        <Link to={`/events/${id}`} className="font-semibold text-primary underline">
          {title}
        </Link>
      </p>
      {bilan?.problems && (
        <p className="mt-2 whitespace-pre-line">
          <strong>{t('bilProblems')} : </strong>
          {bilan.problems}
        </p>
      )}
      {bilan?.recommendations && (
        <p className="mt-2 whitespace-pre-line">
          <strong>{t('bilRecommendations')} : </strong>
          {bilan.recommendations}
        </p>
      )}
    </section>
  )
}

/** The owner keeps a good activity as a starting point for others. */
export function SaveTemplate({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()
  return (
    <form
      className={`${card} flex flex-wrap items-end gap-2`}
      onSubmit={(e) => {
        e.preventDefault()
        void run(async () => saveTemplate(session.identity.uid, name, activity.typeId, await readContent(activity, PARTS))).then(setSaved)
      }}
    >
      <label className="min-w-48 flex-1">
        {t('tplSave')}
        <input
          required
          maxLength={80}
          className={field}
          placeholder={t('tplName')}
          value={name}
          onChange={(e) => {
            setSaved(false)
            setName(e.target.value)
          }}
        />
      </label>
      <button type="submit" className={buttonSecondary} disabled={busy || !name.trim()}>
        {t('save')}
      </button>
      <p role="status" className="w-full font-semibold text-positive empty:hidden">
        {saved && t('saved')}
      </p>
      <Refusal error={error} />
    </form>
  )
}

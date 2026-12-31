import { doc, getDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { lineId, type Activity } from '../../data/activities'
import { loadBilan, saveBilan, type Bilan as Review } from '../../data/children'
import { loansPath } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { fromStored } from '../../inventory/model'
import { buttonPrimary, field } from '../AuthScreen'
import { Figures } from './Budget'
import { fill } from '../inventory/format'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { card } from '../Page'
import { leadsActivity, type Active } from './shared'
import { Failure, Loading } from '../../layout/States'

const EMPTY: Review = { feedback: '', worked: '', problems: '', recommendations: '' }
const FIELDS: [keyof Review, MessageKey][] = [['feedback', 'bilFeedback'], ['worked', 'bilWorked'], ['problems', 'bilProblems'], ['recommendations', 'bilRecommendations']]

/** What came back and what did not, read from the reservations made for this activity. */
function Equipment({ activity }: { activity: Activity }) {
  const { t } = useI18n()
  const [rows, setRows] = useState<{ what: string; out: number; returned: number; lost: number }[]>([])
  useEffect(() => {
    void Promise.all(
      activity.lines.map((line) =>
        getDoc(doc(db, loansPath, lineId(activity, line))).then(
          (d) => {
            const x = d.data()
            return x && x.quantityOut > 0
              ? { what: line.what, out: fromStored(x.quantityOut), returned: fromStored(x.quantityReturned), lost: fromStored(x.quantityLost) }
              : null
          },
          () => null,
        ),
      ),
    ).then((all) => setRows(all.filter((r) => r !== null)))
  }, [activity])
  if (rows.length === 0) return null
  return (
    <section className={card}>
      <h2 className="mb-1 text-base font-bold">{t('bilEquipment')}</h2>
      <ul>
        {rows.map((r) => (
          <li key={r.what} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
            <strong>{r.what}</strong>
            <span className={r.lost > 0 || r.returned < r.out ? 'font-semibold text-negative' : 'text-positive'}>
              {fill(t('bilReturn'), { out: String(r.out), back: String(r.returned), lost: String(r.lost) })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Bilan({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const [review, setReview] = useState<Review | null>(null)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState(false)
  const { busy, error, run } = useAction()
  const leads = leadsActivity(session, activity)

  useEffect(() => {
    loadBilan(activity.id).then((b) => setReview(b ?? EMPTY), () => setFailed(true))
  }, [activity.id])

  if (failed) return <Failure />
  if (!review) return <Loading />

  return (
    <>
      <p className="mb-3 text-sm font-semibold">
        {t('actRegistrations')} : {activity.count}
        {activity.capacity !== null && ` / ${activity.capacity}`}
      </p>
      {leads && <Figures session={session} activity={activity} />}
      <Equipment activity={activity} />
      <form
        className={`${card} grid gap-3`}
        onSubmit={(e) => {
          e.preventDefault()
          void run(() => saveBilan(session.identity.uid, activity.id, review)).then(setSaved)
        }}
      >
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            {t(label)}
            <textarea
              rows={4}
              maxLength={3000}
              readOnly={!leads}
              className={field}
              value={review[key]}
              onChange={(e) => {
                setSaved(false)
                setReview({ ...review, [key]: e.target.value })
              }}
            />
          </label>
        ))}
        <Refusal error={error} />
        {leads && (
          <button type="submit" className={buttonPrimary} disabled={busy}>
            {t('save')}
          </button>
        )}
        <p role="status" className="font-semibold text-positive empty:hidden">
          {saved && t('saved')}
        </p>
      </form>
    </>
  )
}

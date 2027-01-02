import { toast } from '../../layout/toast'
import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isManager, ledUnits } from '../../auth/model'
import { acceptOffer, cancelLoan, collectLoan, declineOffer, newOperationId, reportLost, returnLoan, StockError } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { dayNumber, isoDay, lateOut, MAX_LOAN_DAYS, type Calendar } from '../../inventory/calendar'
import { isOverdue, outstanding, type Item, type Loan, type Measure } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill, quantityField, useQuantity } from './format'
import { chip, unitNames } from './labels'
import { ask } from '../../layout/Confirm'

/**
 * Gives an entry the same operation id until it succeeds, so that a double click or a
 * retry after a lost connection cannot record it twice.
 */
export function useOperation() {
  const pending = useRef(new Map<string, string>())
  return async <T,>(entry: unknown[], action: (op: string) => Promise<T>) => {
    const key = JSON.stringify(entry)
    const op = pending.current.get(key) ?? newOperationId(db)
    pending.current.set(key, op)
    const result = await action(op)
    pending.current.delete(key)
    return result
  }
}

/** Runs a stock action and says plainly why it was refused. */
export function useAction(reload?: () => Promise<void>) {
  const [error, setError] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      toast()
      return true
    } catch (e) {
      setError(e instanceof StockError ? 'invStockError' : 'genericError')
      return false
    } finally {
      await reload?.()
      setBusy(false)
    }
  }
  return { error, busy, run }
}

export function Refusal({ error }: { error: MessageKey | null }) {
  const { t } = useI18n()
  return (
    <p role="alert" className="mb-3 font-semibold text-negative empty:hidden">
      {error && t(error)}
    </p>
  )
}

export function useDay() {
  const { language } = useI18n()
  return (value: string | number) => new Date(typeof value === 'string' ? `${value}T12:00:00` : value).toLocaleDateString(dateLocale(language))
}

/**
 * Said before counting on equipment that should be back. It never blocks. `known` is what
 * the loans this person can read show as overdue, which the figures alone may hide.
 */
export function LateWarning({ item, calendar, known = 0 }: { item: Item; calendar: Calendar; known?: number }) {
  const { t } = useI18n()
  const show = useQuantity()
  const late = Math.max(known, lateOut(item, calendar, dayNumber(today())))
  if (late <= 0) return null
  return (
    <p role="alert" className="w-full rounded-lg border border-negative bg-white p-3 font-semibold text-negative sm:col-span-full">
      {fill(t('invLateOut'), { quantity: show(late, item.measure), item: item.name })}
    </p>
  )
}

/** Takes equipment out of one's own, shared or group stock. */
export function TakeForm({ item, measure, max, units, busy, onSubmit }: {
  item: string
  measure: Measure
  max: number
  units: Unit[]
  busy: boolean
  onSubmit: (unitId: string, quantity: number, expected: string) => Promise<boolean>
}) {
  const { t } = useI18n()
  const show = useQuantity()
  const [chosen, setUnitId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [expected, setExpected] = useState(() => isoDay(dayNumber(today()) + 7))
  const unitId = chosen || (units[0]?.id ?? '')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void onSubmit(unitId, Number(quantity), expected)
  }

  return (
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={submit}>
      <label>
        {t('invBorrower')}
        <select className={field} value={unitId} onChange={(e) => setUnitId(e.target.value)}>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('invQuantity')}
        <input {...quantityField(measure)} max={max} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      <label>
        {t('invExpected')}
        <input required type="date" min={today()} max={isoDay(dayNumber(today()) + MAX_LOAN_DAYS - 1)} className={field} value={expected} onChange={(e) => setExpected(e.target.value)} />
      </label>
      <p className="rounded-lg bg-canvas p-3 font-semibold sm:col-span-3">
        {fill(t('invSaysTakes'), { who: units.find((u) => u.id === unitId)?.name ?? '', quantity: show(Number(quantity) || 0, measure), item })}
      </p>
      <div className="sm:col-span-3">
        <button type="submit" className={buttonPrimary} disabled={busy || !unitId || max <= 0}>
          {t('invConfirmTake')}
        </button>
      </div>
    </form>
  )
}

/**
 * One offer, reservation or loan, written as a sentence, with only the buttons this
 * person can use. The rules check the same things again.
 */
export function LoanRow({ loan, units, items, busy, run, closeNeedId = null, link = true }: {
  loan: Loan
  units: Unit[]
  /** What the viewer can see of the stock, to know whether it needs approval. */
  items: Item[]
  busy: boolean
  run: (action: () => Promise<unknown>) => Promise<boolean>
  /** When accepting this offer covers what was needed. */
  closeNeedId?: string | null
  link?: boolean
}) {
  const { session } = useAuth()
  const { t } = useI18n()
  const show = useQuantity()
  const day = useDay()
  const [returning, setReturning] = useState(false)
  const [good, setGood] = useState<string | null>(null)
  const [damaged, setDamaged] = useState('')
  const once = useOperation()
  if (session.status !== 'active') return null

  const uid = session.identity.uid
  const mine = ledUnits(session)
  const manager = isManager(session)
  const lends = manager || loan.lenderUnitIds.some((id) => mine.includes(id))
  const borrows = manager || mine.includes(loan.borrowerUnitId)
  // The owners hand it over and confirm it is back; free group stock, the borrower does.
  const freeGroupStock = loan.lenderUnitIds.length === 0 && borrows && !items.find((i) => i.id === loan.itemId)?.needsApproval
  const receives = lends || freeGroupStock
  const offered = loan.state === 'offered'
  const reserved = loan.state === 'reserved'
  const now = dayNumber(today())
  const from = loan.startDay ? isoDay(loan.startDay) : null
  // A reservation can be handed over from the day before until the day after its dates.
  const inTime = !loan.startDay || (now >= loan.startDay - 1 && now <= loan.startDay + loan.days)
  const left = outstanding(loan)
  // Until something is typed, everything still out is assumed to come back in good state.
  const goodValue = good ?? String(left)
  const borrower = unitNames(units, [loan.borrowerUnitId])
  const lender = loan.lenderUnitIds.length ? unitNames(units, loan.lenderUnitIds) : t('invGroupStock')
  const amount = show(offered || reserved ? loan.quantityOut : left, loan.measure)

  return (
    <li className="border-t border-line py-3">
      <p className="flex flex-wrap items-center gap-2">
        <span className={`${chip} ${offered ? 'bg-accent/25' : reserved ? 'bg-canvas' : 'bg-primary text-white'}`}>
          {t(offered ? 'invOffer' : reserved ? 'invReserved' : loan.state === 'partial' ? 'invPartlyBack' : 'invOnLoan')}
        </span>
        {isOverdue(loan, today()) && <span className={`${chip} bg-negative text-white`}>{t('invOverdue')}</span>}
        {reserved && !inTime && now > loan.startDay && <span className={`${chip} bg-negative text-white`}>{t('invLapsed')}</span>}
      </p>
      <p className="mt-1 font-semibold">
        {fill(t(offered ? 'invSaysOffers' : reserved ? 'invSaysReserved' : 'invSaysHas'), {
          who: offered ? lender : borrower,
          quantity: amount,
          item: loan.name,
        })}
      </p>
      <p className="text-muted">
        {[
          fill(t('invFrom'), { owner: lender }),
          (offered || reserved) && from && loan.expectedReturnAt
            ? fill(t('invPeriod'), { from: day(from), to: day(loan.expectedReturnAt) })
            : loan.expectedReturnAt && fill(t('invDueBy'), { date: day(loan.expectedReturnAt) }),
        ]
          .filter(Boolean)
          .join(' · ')}
        {link && loan.itemId && lends && (
          <>
            {' · '}
            <Link to={`/inventory/${loan.itemId}`} className="font-semibold text-primary">
              {t('invSeeItem')}
            </Link>
          </>
        )}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {offered && borrows && (
          <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void run(() => acceptOffer(db, uid, loan.id, closeNeedId))}>
            {t('invAccept')}
          </button>
        )}
        {offered && (borrows || lends) && (
          <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => declineOffer(db, uid, loan.id))}>
            {t(borrows ? 'invNoThanks' : 'invWithdraw')}
          </button>
        )}
        {reserved && receives && inTime && (
          <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void run(() => collectLoan(db, uid, loan.id))}>
            {t('invHandOver')}
          </button>
        )}
        {reserved && (borrows || lends) && (
          <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void ask(t('invConfirmCancel'), { danger: true }).then((yes) => yes && run(() => cancelLoan(db, loan.id)))}>
            {t('invCancelReservation')}
          </button>
        )}
        {!offered && !reserved && receives && !returning && (
          <button type="button" className={buttonPrimary} onClick={() => setReturning(true)}>
            {t('invReturn')}
          </button>
        )}
      </div>
      {!offered && !receives && <p className="text-muted">{t(reserved ? 'invOwnerHands' : 'invOwnerConfirms')}</p>}
      {!offered && !reserved && receives && returning && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run(() =>
              once(['return', loan.id, goodValue, damaged], (op) => returnLoan(db, uid, loan.id, Number(goodValue || 0), Number(damaged || 0), op)),
            ).then((ok) => {
              if (ok) {
                setGood(null)
                setDamaged('')
                setReturning(false)
              }
            })
          }}
        >
          <label className="w-36">
            {t('invBackGood')}
            <input {...quantityField(loan.measure, 0)} required={false} max={left} className={field} value={goodValue} onChange={(e) => setGood(e.target.value)} />
          </label>
          <label className="w-36">
            {t('invBackDamaged')}
            <input {...quantityField(loan.measure, 0)} required={false} max={left} className={field} value={damaged} onChange={(e) => setDamaged(e.target.value)} />
          </label>
          <button type="submit" className={buttonPrimary} disabled={busy}>
            {t('save')}
          </button>
          {lends && (
            <button
              type="button"
              className={buttonSecondary}
              disabled={busy}
              onClick={() =>
                void ask(t('invConfirmLost'), { danger: true }).then(
                  (yes) => yes && run(() => once(['lost', loan.id, goodValue], (op) => reportLost(db, uid, loan.id, Number(goodValue || 0), op))),
                )
              }
            >
              {t('invLost')}
            </button>
          )}
          <button type="button" className={buttonSecondary} onClick={() => setReturning(false)}>
            {t('cancel')}
          </button>
        </form>
      )}
    </li>
  )
}

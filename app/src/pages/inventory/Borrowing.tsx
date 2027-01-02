import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isManager, ledUnits, leadsUnits } from '../../auth/model'
import { loadLendable, watchCalendar } from '../../data/inventory'
import { answerNeed, approveRequest, closeNeed, collectLoan, createNeed } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import { dayNumber, freeOn, isoDay, MAX_LOAN_DAYS, type Calendar } from '../../inventory/calendar'
import { fromStored, isOut, MEASURES, toStored, type Item, type Loan, type Measure, type Need } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill, quantityField, useQuantity } from './format'
import { card, MEASURE_KEYS, unitNames } from './labels'
import { useDay } from '../../layout/action'
import { LateWarning, LoanRow, useOperation } from './LoanPanel'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

/** The owners' answer to a request naming their item: reserve all or part of it, or refuse. */
function ApproveForm({ need, items, uid, busy, run }: { need: Need; items: Item[]; uid: string; busy: boolean; run: Run }) {
  const { t } = useI18n()
  const show = useQuantity()
  const item = items.find((i) => i.id === need.itemId)
  const calendar = useCalendar(need.itemId)
  const [typed, setQuantity] = useState<string | null>(null)
  if (!item || !calendar) return null
  const free = freeOn(item, calendar, need.fromDate, need.toDate)
  // Proposed: all that was asked, or what there is.
  const quantity = typed ?? String(Math.min(need.quantity, free))
  const value = Number(quantity) || 0
  const now = need.fromDate <= today()

  const answer = (amount: number, handOver = false) =>
    void run(async () => {
      await approveRequest(db, uid, need.id, amount)
      if (handOver) await collectLoan(db, uid, need.id)
    })

  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-xl bg-canvas p-3"
      onSubmit={(e) => {
        e.preventDefault()
        answer(value)
      }}
    >
      <p className="w-full font-semibold">{fill(t('invFreeThen'), { quantity: show(free, need.measure) })}</p>
      <LateWarning item={item} calendar={calendar} />
      {free > 0 && (
        <>
          <label className="w-32">
            {t('invQuantity')}
            <input {...quantityField(need.measure)} max={Math.min(need.quantity, free)} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <button type="submit" className={buttonPrimary} disabled={busy || value <= 0}>
            {t('invReserve')}
          </button>
          {now && (
            <button type="button" className={buttonSecondary} disabled={busy || value <= 0} onClick={() => answer(value, true)}>
              {t('invReserveHandOver')}
            </button>
          )}
        </>
      )}
      <button type="button" className={buttonSecondary} disabled={busy} onClick={() => answer(0)}>
        {t('invRefuse')}
      </button>
    </form>
  )
}

/** A calendar followed live; null until it has arrived. */
function useCalendar(itemId: string | null) {
  const [state, setState] = useState<{ itemId: string; calendar: Calendar } | null>(null)
  useEffect(() => {
    if (!itemId) return
    return watchCalendar(itemId, (calendar) => setState({ itemId, calendar }), () => setState(null))
  }, [itemId])
  return state && state.itemId === itemId ? state.calendar : null
}

function NeedForm({ uid, mine, units, requestable, preset, busy, run, onDone }: {
  uid: string
  /** Listed items that can be asked for by name. */
  requestable: Item[]
  preset: string
  mine: Unit[]
  units: Unit[]
  busy: boolean
  run: Run
  onDone: () => void
}) {
  const { t } = useI18n()
  const show = useQuantity()
  const [chosen, setBorrower] = useState('')
  const [what, setWhat] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [measure, setMeasure] = useState<Measure>('piece')
  const [fromDate, setFrom] = useState(today())
  const [toDate, setTo] = useState(today())
  const [asked, setAsked] = useState('')
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState(preset)
  const once = useOperation()
  const borrowerUnitId = chosen || (mine[0]?.id ?? '')
  const others = units.filter((u) => u.id !== borrowerUnitId)
  const choices = requestable.filter((i) => !i.unitIds.includes(borrowerUnitId))
  const item = choices.find((i) => i.id === picked)
  const toUnitIds = item ? item.unitIds : asked && asked !== borrowerUnitId ? [asked] : []
  const calendar = useCalendar(item?.id ?? null)
  const lastDay = item ? isoDay(dayNumber(fromDate) + MAX_LOAN_DAYS - 1) : undefined
  // What is not already promised on any of the chosen days.
  const free =
    item && calendar && toDate >= fromDate
      ? freeOn(item, calendar, fromDate, toDate)
      : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const need = {
      itemId: item?.id ?? null,
      what: item?.name ?? what,
      quantity: Number(quantity),
      measure: item?.measure ?? measure,
      fromDate,
      toDate,
      borrowerUnitId,
      toUnitIds,
      note,
    }
    void run(() => once(['need', need], (op) => createNeed(db, uid, need, op))).then((ok) => ok && onDone())
  }

  return (
    <form className={`${card} grid gap-3 sm:grid-cols-2`} onSubmit={submit}>
      {choices.length > 0 && (
        <label className="sm:col-span-2">
          {t('invPickItem')}
          <select className={field} value={item?.id ?? ''} onChange={(e) => setPicked(e.target.value)}>
            <option value="">{t('invSomethingElse')}</option>
            {choices.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {i.unitIds.length ? unitNames(units, i.unitIds) : t('invGroupStock')}
              </option>
            ))}
          </select>
        </label>
      )}
      {!item && (
        <label className="sm:col-span-2">
          {t('invNeedWhat')}
          <input required maxLength={80} autoFocus placeholder={t('invNeedExample')} className={field} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
      )}
      <label>
        {t('invQuantity')}
        <input {...quantityField(item?.measure ?? measure)} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      <label>
        {t('invMeasure')}
        <select className={field} disabled={!!item} value={item?.measure ?? measure} onChange={(e) => setMeasure(e.target.value as Measure)}>
          {MEASURES.map((m) => (
            <option key={m} value={m}>
              {t(MEASURE_KEYS[m])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('invFromDate')}
        <input
          required
          type="date"
          min={today()}
          className={field}
          value={fromDate}
          onChange={(e) => {
            setFrom(e.target.value)
            if (toDate < e.target.value) setTo(e.target.value)
          }}
        />
      </label>
      <label>
        {t('invToDate')}
        <input required type="date" min={fromDate} max={lastDay} className={field} value={toDate} onChange={(e) => setTo(e.target.value)} />
      </label>
      {mine.length > 1 && (
        <label>
          {t('invBorrower')}
          <select className={field} value={borrowerUnitId} onChange={(e) => setBorrower(e.target.value)}>
            {mine.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!item && (
      <label>
        {t('invAskWhom')}
        <select className={field} value={asked} onChange={(e) => setAsked(e.target.value)}>
          <option value="">{t('invEveryUnit')}</option>
          {others.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      )}
      {free !== null && item && (
        <p role="status" className="font-semibold sm:col-span-2">
          {fill(t('invFreeThen'), { quantity: show(free, item.measure) })}
        </p>
      )}
      {item && calendar && <LateWarning item={item} calendar={calendar} />}
      <label className="sm:col-span-2">
        {t('invNote')} ({t('invOptional')})
        <input maxLength={200} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <p className="rounded-lg bg-canvas p-3 font-semibold sm:col-span-2">
        {fill(t('invSaysNeeds'), {
          who: unitNames(units, [borrowerUnitId]),
          quantity: show(Number(quantity) || 0, item?.measure ?? measure),
          item: item?.name ?? (what || '…'),
        })}
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy || !(item || what.trim()) || !borrowerUnitId}>
          {t('invSendRequest')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onDone}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

/** "We can lend this much", or "we don't have it". */
function AnswerForm({ need, units, items, uid, busy, run }: {
  need: Need
  /** The units this person may answer for. */
  units: Unit[]
  items: Item[]
  uid: string
  busy: boolean
  run: Run
}) {
  const { t } = useI18n()
  const show = useQuantity()
  const [chosen, setUnit] = useState('')
  const [quantity, setQuantity] = useState(String(need.quantity))
  const [itemId, setItemId] = useState('')
  const [open, setOpen] = useState(false)
  const once = useOperation()
  const unitId = chosen || (units[0]?.id ?? '')
  // Linking an item from one's inventory lets its figures follow.
  const linkable = items.filter(
    (i) => i.active && i.measure === need.measure && i.unitIds.includes(unitId) && !i.unitIds.includes(need.borrowerUnitId),
  )

  if (!open) {
    return (
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={buttonPrimary} onClick={() => setOpen(true)}>
          {t('invCanLend')}
        </button>
        <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => once(['no', need.id, unitId], (op) => answerNeed(db, uid, need.id, unitId, 0, null, op)))}>
          {t('invCannot')}
        </button>
      </div>
    )
  }

  return (
    <form
      className="mt-2 grid gap-3 rounded-xl bg-canvas p-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        const linked = linkable.some((i) => i.id === itemId) ? itemId : null
        void run(() => once(['offer', need.id, unitId, quantity, linked], (op) => answerNeed(db, uid, need.id, unitId, Number(quantity), linked, op)))
      }}
    >
      {units.length > 1 && (
        <label>
          {t('invBorrower')}
          <select className={field} value={unitId} onChange={(e) => setUnit(e.target.value)}>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t('invQuantity')}
        <input {...quantityField(need.measure)} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      {linkable.length > 0 && (
        <label className="sm:col-span-2">
          {t('invLinkItem')} ({t('invOptional')})
          <select className={field} value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">{t('invNotListed')}</option>
            {linkable.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} ({show(i.available, i.measure)})
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="flex gap-2 sm:col-span-3">
        <button type="submit" className={buttonPrimary} disabled={busy || !unitId}>
          {t('invSendOffer')}
        </button>
        <button type="button" className={buttonSecondary} onClick={() => setOpen(false)}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

/** What still needs this person's attention: requests to answer and offers to accept. */
function useBorrowing(needs: Need[], loans: Loan[], units: Unit[]) {
  const { session } = useAuth()
  if (session.status !== 'active') return { mine: [], ours: [], others: [], answerers: () => [] as Unit[], waiting: 0 }
  const manager = isManager(session)
  const myIds = ledUnits(session)
  const mine = units.filter((u) => u.active && (manager || myIds.includes(u.id)))
  const ours = needs.filter((n) => manager || myIds.includes(n.borrowerUnitId))
  // Units that may still answer a request in words: asked, not the borrower, silent so far.
  const answerers = (need: Need) =>
    mine.filter(
      (u) =>
        u.id !== need.borrowerUnitId &&
        (need.toUnitIds.length === 0 || need.toUnitIds.includes(u.id)) &&
        !loans.some((l) => l.needId === need.id && l.lenderUnitIds.includes(u.id)),
    )
  // A named item is answered by its owners; group stock by the Chef de Groupe.
  const owns = (need: Need) => manager || need.toUnitIds.some((id) => myIds.includes(id))
  // Once its dates are over a request can only be withdrawn, not answered.
  const coming = needs.filter((n) => n.toDate >= today())
  const others = coming.filter((n) =>
    n.itemId ? owns(n) && !myIds.includes(n.borrowerUnitId) : !ours.includes(n) && myIds.some((id) => n.toUnitIds.length === 0 || n.toUnitIds.includes(id)),
  )
  const offersToUs = loans.filter((l) => l.state === 'offered' && (manager || myIds.includes(l.borrowerUnitId)))
  const waiting = offersToUs.length + others.filter((n) => (n.itemId ? true : !manager && answerers(n).length > 0)).length
  return { mine, ours, others, answerers, waiting }
}

export function Borrowing({ needs, loans, units, items, busy, run }: {
  needs: Need[]
  loans: Loan[]
  units: Unit[]
  items: Item[]
  busy: boolean
  run: Run
}) {
  const { session } = useAuth()
  const { t } = useI18n()
  const show = useQuantity()
  const day = useDay()
  const [params] = useSearchParams()
  const preset = params.get('ask') ?? ''
  const [asking, setAsking] = useState(preset !== '')
  const [lendable, setLendable] = useState<Item[]>([])
  const canAsk = session.status === 'active' && (isManager(session) || leadsUnits(session))
  useEffect(() => {
    if (canAsk) loadLendable().then(setLendable, () => setLendable([]))
  }, [canAsk])
  const { mine, ours, others, answerers } = useBorrowing(needs, loans, units)
  if (session.status !== 'active') return null
  const uid = session.identity.uid
  // Others' lendable equipment, and group stock that needs approval.
  const requestable = [...new Map([...lendable, ...items.filter((i) => i.active && i.needsApproval)].map((i) => [i.id, i])).values()]
  const everything = [...new Map([...lendable, ...items].map((i) => [i.id, i])).values()]
  // Refusals of named requests stay visible for a week.
  const refused = loans.filter(
    (l) => l.state === 'declined' && l.id === l.needId && ours.every((n) => n.id !== l.needId) && Date.now() - l.createdAt < 7 * 86_400_000,
  )

  const describe = (need: Need) => (
    <>
      <p className="font-semibold">
        {fill(t('invSaysNeeds'), { who: unitNames(units, [need.borrowerUnitId]), quantity: show(need.quantity, need.measure), item: need.what })}
      </p>
      <p className="text-muted">
        {fill(t('invPeriod'), { from: day(need.fromDate), to: day(need.toDate) })} ·{' '}
        {need.toUnitIds.length ? unitNames(units, need.toUnitIds) : t('invEveryUnit')}
        {need.note && ` · ${need.note}`}
      </p>
    </>
  )
  const answers = (need: Need) => loans.filter((l) => l.needId === need.id)
  const agreed = (l: Loan) => l.state === 'reserved' || l.state === 'closed' || isOut(l)
  const accepted = (need: Need) => fromStored(answers(need).filter(agreed).reduce((sum, l) => sum + toStored(l.quantityOut), 0))
  // Accepting closes the request once enough has been agreed.
  const closes = (offer: Loan) => {
    const need = ours.find((n) => n.id === offer.needId)
    return need && toStored(accepted(need)) + toStored(offer.quantityOut) >= toStored(need.quantity) ? need.id : null
  }
  // Offers for a closed request can no longer be accepted, but stay visible until dealt with.
  const current = loans.filter((l) => isOut(l) || l.state === 'reserved' || (l.state === 'offered' && !ours.some((n) => n.id === l.needId)))

  return (
    <>
      {asking ? (
        <NeedForm uid={uid} mine={mine} units={units} requestable={requestable} preset={preset} busy={busy} run={run} onDone={() => setAsking(false)} />
      ) : (
        <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setAsking(true)}>
          {t('invNeedNew')}
        </button>
      )}

      {others.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-base font-bold">{t('invAskedOfYou')}</h2>
          <ul>
            {others.map((need) => (
              <li key={need.id} className="border-t border-line py-3">
                {describe(need)}
                {need.itemId ? (
                  <ApproveForm need={need} items={everything} uid={uid} busy={busy} run={run} />
                ) : answerers(need).length > 0 ? (
                  <AnswerForm need={need} units={answerers(need)} items={items} uid={uid} busy={busy} run={run} />
                ) : (
                  <p className="mt-1 font-semibold text-positive">{t('invAnswered')}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={card}>
        <h2 className="mb-2 text-base font-bold">{t('invOurNeeds')}</h2>
        {refused.map((l) => (
          <p key={l.id} className="border-t border-line py-2 text-negative">
            {fill(t('noteDeclined'), { who: l.lenderUnitIds.length ? unitNames(units, l.lenderUnitIds) : t('invGroupStock'), what: l.name })}
          </p>
        ))}
        {ours.length === 0 ? (
          <p>{t('invNoNeeds')}</p>
        ) : (
          <ul>
            {ours.map((need) => (
              <li key={need.id} className="border-t border-line py-3">
                {describe(need)}
                {accepted(need) > 0 && <p>{fill(t('invSoFar'), { quantity: show(accepted(need), need.measure) })}</p>}
                {answers(need).length === 0 && <p className="text-muted">{t('invNoAnswer')}</p>}
                <ul className="ml-3">
                  {answers(need).map((l) =>
                    l.state === 'offered' ? (
                      <LoanRow key={l.id} loan={l} units={units} items={everything} busy={busy} run={run} closeNeedId={closes(l)} />
                    ) : (
                      l.state === 'declined' && (
                        <li key={l.id} className="py-1 text-muted">
                          {fill(t('invSaysDeclined'), { who: unitNames(units, l.lenderUnitIds) })}
                        </li>
                      )
                    ),
                  )}
                </ul>
                {/* A manager can also answer another unit's request on its behalf. */}
                {isManager(session) && !need.itemId && need.toDate >= today() && answerers(need).length > 0 && (
                  <AnswerForm need={need} units={answerers(need)} items={items} uid={uid} busy={busy} run={run} />
                )}
                <button type="button" className={`${buttonSecondary} mt-2`} disabled={busy} onClick={() => void run(() => closeNeed(db, need.id))}>
                  {t(accepted(need) > 0 ? 'invCloseNeed' : 'invCancelRequest')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <h2 className="mb-2 text-base font-bold">{t('invOpenLoans')}</h2>
        {current.length === 0 ? (
          <p>{t('invNoLoans')}</p>
        ) : (
          <ul>
            {current.map((l) => (
              <LoanRow key={l.id} loan={l} units={units} items={everything} busy={busy} run={run} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

import { isCp } from '../../auth/model'
import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState, type FormEvent } from 'react'
import { isLive } from '../../activities/model'
import { today } from '../../attendance/model'
import { addLine, lineId, newActivityId, removeLine, type Activity, type Line } from '../../data/activities'
import { loadLendable, loadUnitNames, watchItems } from '../../data/inventory'
import { bookLoan, calendarRef, collectLoan, createNeed, loansPath, needsPath, returnLoan } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import { dayNumber, freeOn, MAX_LOAN_DAYS, span, type Calendar } from '../../inventory/calendar'
import { fromStored, toStored, type Item } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { quantityField, useQuantity, fill } from '../inventory/format'
import { card, chip, unitNames } from '../inventory/labels'
import { LateWarning, Refusal, useAction } from '../inventory/LoanPanel'
import { leadsActivity, preparesActivity, type Active } from './shared'

/** Where one line stands, read from the reservation and the request that carry its id. */
interface Status {
  loan: { state: string; out: number } | null
  asked: boolean
  /** The request for this line was withdrawn and nothing came of it. */
  withdrawn: boolean
}

function useStatuses(activity: Activity, enabled: boolean) {
  const [statuses, setStatuses] = useState<Record<string, Status>>({})
  const ids = activity.lines.map((l) => lineId(activity, l)).join(' ')
  useEffect(() => {
    if (!enabled || !ids) return
    const set = (id: string, part: Partial<Status>) =>
      setStatuses((s) => ({ ...s, [id]: { ...(s[id] ?? { loan: null, asked: false, withdrawn: false }), ...part } }))
    const stops = ids.split(' ').flatMap((id) => [
      onSnapshot(
        doc(db, loansPath, id),
        (d) => {
          const x = d.data()
          set(id, { loan: x ? { state: x.state, out: fromStored(x.quantityOut - x.quantityReturned - x.quantityLost) } : null })
        },
        () => {},
      ),
      onSnapshot(doc(db, needsPath, id), (d) => set(id, { asked: d.data()?.state === 'open', withdrawn: d.data()?.state === 'closed' }), () => {}),
    ])
    return () => stops.forEach((stop) => stop())
  }, [ids, enabled])
  return statuses
}

/** How much of an item is not promised to anyone on the activity's days. */
function Missing({ item, line, activity }: { item: Item; line: Line; activity: Activity }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const [calendar, setCalendar] = useState<Calendar | null>(null)
  useEffect(() => {
    getDoc(calendarRef(db, item.id)).then(
      (d) => setCalendar(d.data()?.days ?? {}),
      () => setCalendar(null),
    )
  }, [item])
  if (!calendar) return null
  const free = freeOn(item, calendar, activity.fromDate, activity.toDate)
  const missing = fromStored(toStored(line.quantity) - toStored(free))
  return (
    <>
      <span className={missing > 0 ? 'font-semibold text-negative' : 'text-muted'}>
        {missing > 0 ? fill(t('actMissing'), { quantity: quantity(missing, item.measure) }) : fill(t('invFreeThen'), { quantity: quantity(free, item.measure) })}
      </span>
      <LateWarning item={item} calendar={calendar} />
    </>
  )
}

function AddLine({ items, units, busy, onAdd }: { items: Item[]; units: Unit[]; busy: boolean; onAdd: (line: Line) => Promise<boolean> }) {
  const { t } = useI18n()
  const [itemId, setItemId] = useState('')
  const [what, setWhat] = useState('')
  const [quantity, setQuantity] = useState('1')
  const item = items.find((i) => i.id === itemId)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const line = { key: newActivityId().slice(0, 8), itemId: item?.id ?? null, what: item?.name ?? what.trim(), quantity: Number(quantity) }
    if (await onAdd(line)) {
      setWhat('')
      setItemId('')
      setQuantity('1')
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 grid gap-2 border-t border-line pt-3 sm:grid-cols-3">
      <label>
        {t('invPickItem')}
        <select className={field} value={itemId} onChange={(e) => setItemId(e.target.value)}>
          <option value="">{t('invSomethingElse')}</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name} · {i.unitIds.length ? unitNames(units, i.unitIds) : t('invGroupStock')}
            </option>
          ))}
        </select>
      </label>
      {!item && (
        <label>
          {t('invNeedWhat')}
          <input required maxLength={80} className={field} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
      )}
      <label>
        {t('invQuantity')}
        <input {...quantityField(item?.measure ?? 'piece')} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      <button type="submit" className={`${buttonSecondary} self-end`} disabled={busy}>
        {t('actAddLine')}
      </button>
    </form>
  )
}

/** The checklist. Stock only moves through reservations, requests, hand-overs and returns. */
export function Materials({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const { busy, error, run } = useAction()
  const [failed, setFailed] = useState<string[]>([])
  const [units, setUnits] = useState<Unit[]>([])
  const [own, setOwn] = useState<Item[]>([])
  const [lendable, setLendable] = useState<Item[]>([])
  const uid = session.identity.uid
  const unitId = activity.unitId ?? ''
  const leads = leadsActivity(session, activity)
  const prepares = preparesActivity(session, activity)
  // Followed live only while it can matter: past activities would add reads for nothing.
  const recent = isLive(activity.state) || dayNumber(today()) - dayNumber(activity.toDate) <= 30
  const materials = leads && recent
  const statuses = useStatuses(activity, materials)
  const planned = isLive(activity.state)

  useEffect(() => {
    const quiet = () => {}
    loadUnitNames(session).then(setUnits, quiet)
    if (!isCp(session)) loadLendable().then(setLendable, quiet)
    return watchItems(session, (items) => setOwn(items.filter((i) => !i.subUnitId)), quiet)
  }, [session])

  // A group-wide activity has no unit to lend to.
  if (activity.unitId === null) return <p className={card}>{t('wsNoGroupMaterials')}</p>

  const items = [...new Map([...lendable, ...own].map((i) => [i.id, i])).values()].filter((i) => i.active)
  const lines = activity.lines.map((line) => {
    const id = lineId(activity, line)
    const item = items.find((i) => i.id === line.itemId)
    const { loan, asked, withdrawn } = statuses[id] ?? { loan: null, asked: false, withdrawn: false }
    // Own, shared and free group stock is reserved directly; anything else is asked for.
    const direct = !!item && (item.unitIds.includes(unitId) || (item.unitIds.length === 0 && !item.needsApproval))
    const status = loan
      ? loan.state === 'reserved' ? 'actReady' : loan.state === 'declined' ? 'actRefused' : loan.state === 'cancelled' ? 'actCancelled'
      : loan.state === 'closed' ? 'actBack' : loan.state === 'offered' ? 'actAsked' : 'actOut'
      : asked ? 'actAsked' : withdrawn ? 'actCancelled' : item ? 'actToPrepare' : 'actByHand'
    // Once nothing is pending or out, the line can be removed (and added afresh).
    const settled = !asked && (!loan || ['closed', 'cancelled', 'declined'].includes(loan.state))
    return { line, id, item, loan, asked, withdrawn, settled, direct, status } as const
  })
  const toPrepare = lines.filter((l) => l.item && !l.loan && !l.asked && !l.withdrawn)
  const reserved = lines.filter((l) => l.loan?.state === 'reserved')
  // Equipment changes hands from the day before until the day after, no earlier.
  const now = dayNumber(today())
  const due = now >= dayNumber(activity.fromDate) - 1 && now <= dayNumber(activity.toDate) + 1 ? reserved : []
  const out = lines.filter((l) => l.loan?.state === 'open' || l.loan?.state === 'partial')
  const bookable = span(activity.fromDate, activity.toDate) <= MAX_LOAN_DAYS && activity.fromDate >= today()

  // One line failing must not stop the others; each has its own id, so retrying is safe.
  const each = (list: typeof lines, action: (l: (typeof lines)[number]) => Promise<unknown>) =>
    run(async () => {
      const refused: string[] = []
      for (const l of list) await action(l).catch(() => refused.push(l.line.what))
      setFailed(refused)
    })

  const prepare = () =>
    each(toPrepare, ({ line, id, item, direct }) =>
      direct
        ? bookLoan(db, uid, item!.id, unitId, line.quantity, activity.fromDate, activity.toDate, id)
        : createNeed(
            db,
            uid,
            {
              itemId: item!.id,
              what: item!.name,
              quantity: line.quantity,
              measure: item!.measure,
              fromDate: activity.fromDate,
              toDate: activity.toDate,
              borrowerUnitId: unitId,
              toUnitIds: item!.unitIds,
              note: activity.title,
            },
            id,
          ),
    )

  return (
    <section className={card}>
      {lines.length === 0 && <p className="text-muted">{t('wsNoMaterials')}</p>}
      <ul>
        {lines.map(({ line, item, loan, asked, settled, status }) => (
          <li key={line.key} className="flex flex-wrap items-center gap-2 border-t border-line py-2">
            <span className="font-semibold">
              {line.what} × {quantity(line.quantity, item?.measure ?? 'piece')}
            </span>
            {materials && <span className={`${chip} ${status === 'actRefused' ? 'bg-negative text-white' : 'bg-canvas'}`}>{t(status)}</span>}
            {item && <span className="text-muted">{item.unitIds.length ? unitNames(units, item.unitIds) : t('invGroupStock')}</span>}
            {materials && planned && item && !loan && !asked && <Missing item={item} line={line} activity={activity} />}
            {leads && planned && settled && (
              <button type="button" className="ml-auto min-h-11 px-2 font-semibold text-primary" disabled={busy} onClick={() => void run(() => removeLine(activity.id, line))}>
                {t('actRemove')}
              </button>
            )}
          </li>
        ))}
      </ul>
      <Refusal error={error} />
      {failed.length > 0 && (
        <p role="alert" className="text-negative">
          {fill(t('actFailed'), { names: failed.join(', ') })}
        </p>
      )}
      {materials && (
        <div className="mt-2 flex flex-wrap gap-2">
          {planned && toPrepare.length > 0 && (
            <button type="button" className={buttonPrimary} disabled={busy || !bookable} onClick={() => void prepare()}>
              {t('actPrepare')}
            </button>
          )}
          {planned && due.length > 0 && (
            <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void each(due, (l) => collectLoan(db, uid, l.id))}>
              {t('actHandOver')}
            </button>
          )}
          {out.length > 0 && (
            <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void each(out, (l) => returnLoan(db, uid, l.id, l.loan!.out))}>
              {t('actReturnAll')}
            </button>
          )}
        </div>
      )}
      {materials && planned && toPrepare.length > 0 && !bookable && <p className="text-muted">{t('actTooLong')}</p>}
      {prepares && planned && <AddLine items={items} units={units} busy={busy} onAdd={(line) => run(() => addLine(activity.id, line))} />}
    </section>
  )
}

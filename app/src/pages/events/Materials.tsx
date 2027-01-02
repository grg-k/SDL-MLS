import { isCp } from '../../auth/model'
import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { isLive } from '../../activities/model'
import { today } from '../../attendance/model'
import { addLine, lineId, newActivityId, removeLine, type Activity, type Line } from '../../data/activities'
import { loadLendable, loadUnitNames, watchItems } from '../../data/inventory'
import { bookLoan, calendarRef, collectLoan, createNeed, loansPath, needsPath, returnLoan } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { dayNumber, freeOn, MAX_LOAN_DAYS, span, type Calendar } from '../../inventory/calendar'
import { fromStored, toStored, type Item } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { quantityField, useQuantity, fill } from '../inventory/format'
import { card, chip, unitNames } from '../inventory/labels'
import { LateWarning, Refusal, useAction } from '../inventory/LoanPanel'
import { leadsActivity, preparesActivity, seesMoney, type Active } from './shared'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'
import { removeRecord, saveRecord, watchRecords } from '../../data/children'
import { CURRENCIES, fromMinor, toMinor, type Currency } from '../../data/registrations'
import type { BudgetLine } from '../../activities/plan'
import { Icon } from '../../layout/Icon'
import { useMoney } from './fields'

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

type Source = 'stock' | 'buy' | 'bring'

/** What is to be bought is also an expense in the activity's budget, under the line's own key. */
const expense = (line: Line, estimated: number, currency: Currency, actual: number | null = null): BudgetLine => ({
  id: line.key, kind: 'expense', categoryId: '', description: `${line.what} × ${line.quantity}`.slice(0, 120), currency, estimated, actual, responsible: '', docUrl: '',
})

/** Something a game asks for that is not on the list yet. */
export interface Wanted {
  what: string
  quantity: number
  game: string
}
const plain = (name: string) => name.toLowerCase().replace(/s\b/g, '').trim()
const same = (a: string, b: string) => plain(a).includes(plain(b)) || plain(b).includes(plain(a))

function AddLine({ start, items, units, busy, money, onAdd }: { start?: Wanted; items: Item[]; units: Unit[]; busy: boolean; money: boolean; onAdd: (line: Line, cost: Cost | null) => Promise<boolean> }) {
  const { t } = useI18n()
  const match = start && items.find((i) => same(i.name, start.what))
  const [source, setSource] = useState<Source>(match || (!start && items.length) ? 'stock' : 'bring')
  const [itemId, setItemId] = useState(match?.id ?? '')
  const [what, setWhat] = useState(start?.what ?? '')
  const [quantity, setQuantity] = useState(String(start?.quantity ?? 1))
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState('')
  const [currency, setCurrency] = useState<Currency>('USD')
  const item = source === 'stock' ? items.find((i) => i.id === itemId) : undefined
  const submit = async () => {
    const name = item?.name ?? (source === 'stock' ? '' : what.trim())
    if (!name || !(Number(quantity) > 0)) return
    const line = { key: newActivityId().slice(0, 8), itemId: item?.id ?? null, what: name, quantity: Number(quantity), ...(source === 'bring' && from.trim() ? { from: from.trim() } : {}) }
    if (await onAdd(line, source === 'buy' ? { estimated: toMinor(Number(price || 0), currency), currency } : null)) {
      setWhat('')
      setItemId('')
      setQuantity('1')
      setPrice('')
      setFrom('')
    }
  }
  const choices: [Source, MessageKey][] = [['stock', 'matStock'], ...(money ? [['buy', 'matBuy'] as [Source, MessageKey]] : []), ['bring', 'matBring']]
  return (
    <div
      className="mt-3 flex flex-wrap items-end gap-2 rounded-lg bg-canvas p-3"
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key !== 'Enter' || (e.target as HTMLElement).tagName === 'BUTTON') return
        e.preventDefault()
        void submit()
      }}
    >
      <div className="tabs w-full" role="group" aria-label={t('matFrom')}>
        {choices.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={source === value} className={`min-h-11 rounded-lg px-3 font-semibold ${source === value ? 'bg-primary text-white' : 'bg-white'}`} onClick={() => setSource(value)}>
            {t(label)}
          </button>
        ))}
      </div>
      {source === 'stock' ? (
        <label className="min-w-0 flex-1 basis-48">
          {t('invPickItem')}
          <select className={field} value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">—</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {i.unitIds.length ? unitNames(units, i.unitIds) : t('invGroupStock')}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="min-w-0 flex-1 basis-48">
          {t('invNeedWhat')}
          <input maxLength={80} className={field} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
      )}
      <label className="w-24">
        {t('invQuantity')}
        <input {...quantityField(item?.measure ?? 'piece')} className={field} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </label>
      {source === 'bring' && (
        <label className="min-w-0 flex-1 basis-40">
          {t('matFromWhere')}
          <input maxLength={80} placeholder={t('matFromHint')} className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
      )}
      {source === 'buy' && (
        <>
          <label className="w-32">
            {t('matPlanned')}
            <input type="number" min={0} step={currency === 'LBP' ? 1 : 0.01} inputMode="decimal" className={field} value={price} onChange={(e) => setPrice(e.target.value)} />
          </label>
          <label className="w-24">
            {t('actCurrency')}
            <select className={field} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
              {CURRENCIES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </>
      )}
      <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void submit()}>
        {t('actAddLine')}
      </button>
    </div>
  )
}

/** Where a brought thing comes from, added or changed afterwards. */
function FromForm({ value, busy, onSave, onCancel }: { value: string; busy: boolean; onSave: (from: string) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [from, setFrom] = useState(value)
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSave(from.trim())
      }}
    >
      <label className="min-w-0 flex-1 basis-40">
        {t('matFromWhere')}
        <input maxLength={80} placeholder={t('matFromHint')} className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <button type="submit" className={buttonPrimary} disabled={busy}>
        {t('save')}
      </button>
      <button type="button" className={buttonSecondary} onClick={onCancel}>
        {t('cancel')}
      </button>
    </form>
  )
}

type Cost = { estimated: number; currency: Currency }
export interface NewLine {
  line: Line
  cost: Cost | null
}

/** Everything that can be picked from the stock, and the names of the Unités that own it. */
function useStock(session: Active) {
  const [units, setUnits] = useState<Unit[]>([])
  const [own, setOwn] = useState<Item[]>([])
  const [lendable, setLendable] = useState<Item[]>([])
  useEffect(() => {
    const quiet = () => {}
    loadUnitNames(session).then(setUnits, quiet)
    if (!isCp(session)) loadLendable().then(setLendable, quiet)
    return watchItems(session, (items) => setOwn(items.filter((i) => !i.subUnitId)), quiet)
  }, [session])
  return { units, items: [...new Map([...lendable, ...own].map((i) => [i.id, i])).values()].filter((i) => i.active) }
}

/** The add fields on their own, for a list that is saved later. */
export function MaterialPicker({ session, money, onAdd }: { session: Active; money: boolean; onAdd: (added: NewLine) => void }) {
  const { units, items } = useStock(session)
  return (
    <AddLine
      items={items}
      units={units}
      busy={false}
      money={money}
      onAdd={(line, cost) => {
        onAdd({ line, cost })
        return Promise.resolve(true)
      }}
    />
  )
}

/** What is to be bought goes into the budget with its line. */
export async function addMaterial(uid: string, activityId: string, { line, cost }: NewLine) {
  await addLine(activityId, line)
  if (cost) await saveRecord(uid, activityId, 'budget', expense(line, cost.estimated, cost.currency))
}

/** The price planned for something bought, and what was paid for it. */
function PriceForm({ cost, busy, onSave, onCancel }: { cost: BudgetLine; busy: boolean; onSave: (line: BudgetLine) => void; onCancel: () => void }) {
  const { t } = useI18n()
  const [estimated, setEstimated] = useState(String(fromMinor(cost.estimated, cost.currency)))
  const [actual, setActual] = useState(cost.actual === null ? '' : String(fromMinor(cost.actual, cost.currency)))
  const step = cost.currency === 'LBP' ? 1 : 0.01
  return (
    <form
      className="flex w-full flex-wrap items-end gap-2 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ ...cost, estimated: toMinor(Number(estimated || 0), cost.currency), actual: actual === '' ? null : toMinor(Number(actual), cost.currency) })
      }}
    >
      <label className="w-32">
        {t('matPlanned')}
        <input type="number" min={0} step={step} className={field} value={estimated} onChange={(e) => setEstimated(e.target.value)} />
      </label>
      <label className="w-32">
        {t('matPaid')}
        <input type="number" min={0} step={step} className={field} value={actual} onChange={(e) => setActual(e.target.value)} />
      </label>
      <button type="submit" className={buttonPrimary} disabled={busy}>
        {t('save')}
      </button>
      <button type="button" className={buttonSecondary} onClick={onCancel}>
        {t('cancel')}
      </button>
    </form>
  )
}

/** The checklist. Stock only moves through reservations, requests, hand-overs and returns. */
export function Materials({ session, activity, flat, wanted = [] }: { session: Active; activity: Activity; flat?: boolean; wanted?: Wanted[] }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const { busy, error, run } = useAction()
  const [failed, setFailed] = useState<string[]>([])
  const { units, items } = useStock(session)
  const uid = session.identity.uid
  const unitId = activity.unitId ?? ''
  const leads = leadsActivity(session, activity)
  const prepares = preparesActivity(session, activity)
  // Followed live only while it can matter: past activities would add reads for nothing.
  const recent = isLive(activity.state) || dayNumber(today()) - dayNumber(activity.toDate) <= 30
  const materials = leads && recent
  const statuses = useStatuses(activity, materials)
  const planned = isLive(activity.state)
  const money = useMoney()
  const pays = seesMoney(session, activity)
  const [costs, setCosts] = useState<BudgetLine[]>([])
  const [pricing, setPricing] = useState<string | null>(null)
  // The add form: closed, empty, or started from what a game asks for.
  const [adding, setAdding] = useState<Wanted | boolean>(false)
  useEffect(() => {
    if (pays) return watchRecords(activity.id, 'budget', setCosts, () => setCosts([]))
  }, [activity.id, pays])

  // A group-wide activity has no unit to lend to.
  if (activity.unitId === null) return <p className={flat ? 'text-muted' : card}>{t('wsNoGroupMaterials')}</p>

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
  const missing = wanted.filter((w, i) => !activity.lines.some((l) => same(l.what, w.what)) && wanted.findIndex((o) => same(o.what, w.what)) === i)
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

  // Something to buy is removed from the budget with its line, and comes back with it.
  const drop = (line: Line, cost?: BudgetLine) =>
    confirmDelete(
      line.what,
      run,
      async () => {
        await removeLine(activity.id, line)
        if (cost) await removeRecord(activity.id, 'budget', line.key)
      },
      async () => {
        await addLine(activity.id, line)
        if (cost) await saveRecord(uid, activity.id, 'budget', cost)
      },
    )
  const bought = costs.filter((cost) => activity.lines.some((l) => l.key === cost.id))
  const sum = (currency: Currency, key: 'estimated' | 'actual') => bought.filter((b) => b.currency === currency).reduce((n, b) => n + (b[key] ?? 0), 0)
  const columns = `grid items-center gap-x-2 ${pays ? 'grid-cols-[minmax(0,1fr)_2.5rem_5rem] sm:grid-cols-[minmax(0,2fr)_4rem_minmax(0,1.2fr)_8rem_7rem_6rem]' : 'grid-cols-[minmax(0,1fr)_2.5rem] sm:grid-cols-[minmax(0,2fr)_4rem_minmax(0,1.2fr)_8rem_6rem]'}`

  // Grouped by where it is got: each place of the stock first, then the shop, then home.
  const placed = lines.map((l) => {
    const cost = costs.find((x) => x.id === l.line.key)
    const kind = l.line.itemId ? 'stock' : cost ? 'buy' : 'bring'
    const label = kind === 'stock' ? l.item?.location || t('matLocal') : kind === 'buy' ? t('matBuy') : [t('matBring'), l.line.from].filter(Boolean).join(' · ')
    return { ...l, cost, kind, label } as const
  })
  const order = { stock: 0, buy: 1, bring: 2 }
  const groups = [...new Set([...placed].sort((a, b) => order[a.kind] - order[b.kind] || a.label.localeCompare(b.label)).map((l) => `${l.kind}|${l.label}`))].map((key) => {
    const of = placed.filter((l) => `${l.kind}|${l.label}` === key).sort((a, b) => a.line.what.localeCompare(b.line.what))
    return { key, kind: of[0]!.kind, label: of[0]!.label, lines: of }
  })
  const TONES = { stock: ['bg-primary-soft text-primary', 'border-l-primary'], buy: ['bg-accent-soft', 'border-l-accent'], bring: ['bg-positive-soft text-positive', 'border-l-positive'] }

  return (
    <section className={flat ? '' : card}>
      {lines.length === 0 ? (
        <p className="text-muted">{t('wsNoMaterials')}</p>
      ) : (
        <>
          <div className={`${columns} border-b-2 border-primary pb-1 font-bold text-muted`} aria-hidden="true">
            <span>{t('matItem')}</span>
            <span>{t('matQty')}</span>
            <span className="max-sm:hidden">{t('matFrom')}</span>
            <span className="max-sm:hidden">{t('matState')}</span>
            {pays && <span className="text-right">{t('matPrice')}</span>}
          </div>
          {groups.map((group) => (
          <div key={group.key} className="mt-3">
          <h3 className={`rounded-t-lg border-l-4 px-2 py-1.5 font-bold ${TONES[group.kind].join(' ')}`}>
            {group.label} · {group.lines.length}
          </h3>
          <ul>
            {group.lines.map(({ line, item, loan, asked, settled, status, cost }) => {
              const removable = leads && planned && settled
              const from = item ? (item.unitIds.length ? unitNames(units, item.unitIds) : t('invGroupStock')) : line.itemId || cost ? '' : line.from ?? ''
              const state = cost ? t(cost.actual === null ? 'matToBuy' : 'matBought') : materials && line.itemId ? t(status) : ''
              const tone = status === 'actRefused' ? 'bg-negative text-white' : 'bg-canvas'
              return (
                <SwipeRow key={line.key} rowClassName={`border-l-4 ${TONES[group.kind][1]}`} name={line.what} disabled={busy} onEdit={(cost ? leads : !line.itemId && prepares && planned) ? () => setPricing(line.key) : undefined} onRemove={removable ? () => drop(line, cost) : undefined} className="bg-white py-2 pl-2">
                  <div className={columns}>
                    <span className="min-w-0 break-words">
                      {item ? (
                        <Link to={`/inventory/${item.id}`} className="inline-flex min-h-8 items-center font-semibold text-primary underline">
                          {line.what}
                        </Link>
                      ) : (
                        <span className="font-semibold">{line.what}</span>
                      )}
                      <span className="block text-muted sm:hidden">{[from, state].filter(Boolean).join(' · ')}</span>
                      {materials && planned && item && !loan && !asked && (
                        <span className="block">
                          <Missing item={item} line={line} activity={activity} />
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">{(item?.measure ?? 'piece') === 'piece' ? line.quantity : quantity(line.quantity, item!.measure)}</span>
                    <span className="max-sm:hidden">{from || '—'}</span>
                    <span className="max-sm:hidden">{state && <span className={`${chip} ${tone}`}>{state}</span>}</span>
                    {pays && (
                      <span className="text-right tabular-nums">
                        {cost ? money(cost.actual ?? cost.estimated, cost.currency) : '—'}
                      </span>
                    )}
                    <span className="pointer-coarse:hidden flex justify-end max-sm:col-span-full">
                      {(cost ? leads : !line.itemId && prepares && planned) && (
                        <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary" aria-label={`${t('edit')} : ${line.what}`} onClick={() => setPricing(line.key)}>
                          <Icon name="edit" className="size-4" />
                        </button>
                      )}
                      {removable && (
                        <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary" aria-label={`${t('actRemove')} : ${line.what}`} disabled={busy} onClick={() => drop(line, cost)}>
                          <Icon name="trash" className="size-4" />
                        </button>
                      )}
                    </span>
                  </div>
                  {!cost && !line.itemId && pricing === line.key && (
                    <FromForm
                      value={line.from ?? ''}
                      busy={busy}
                      onCancel={() => setPricing(null)}
                      onSave={(from) =>
                        void run(async () => {
                          const { from: _, ...rest } = line
                          await removeLine(activity.id, line)
                          await addLine(activity.id, from ? { ...rest, from } : rest)
                        }).then((ok) => ok && setPricing(null))
                      }
                    />
                  )}
                  {cost && pricing === line.key && (
                    <PriceForm cost={cost} busy={busy} onCancel={() => setPricing(null)} onSave={(next) => void run(() => saveRecord(uid, activity.id, 'budget', next)).then((ok) => ok && setPricing(null))} />
                  )}
                </SwipeRow>
              )
            })}
          </ul>
          </div>
          ))}
          {bought.length > 0 &&
            CURRENCIES.filter((x) => bought.some((b) => b.currency === x)).map((x) => (
              <p key={x} className="mt-2 text-right font-bold tabular-nums">
                {fill(t('matTotal'), { planned: money(sum(x, 'estimated'), x), paid: money(sum(x, 'actual'), x) })}
              </p>
            ))}
        </>
      )}
      {missing.length > 0 && (
        <div className="mt-3 border-l-4 border-l-negative pl-2">
          <h3 className="font-bold">{t('matFromGames')}</h3>
          <ul>
            {missing.map((w) => (
              <li key={w.what} className="flex min-h-11 items-center justify-between gap-2 border-b border-line">
                <span className="min-w-0 break-words">
                  {w.quantity > 1 && `${w.quantity} × `}
                  {w.what} <span className="text-muted">· {w.game}</span>
                </span>
                {prepares && planned && (
                  <button type="button" className={`${buttonSecondary} shrink-0`} aria-label={`${t('matChoose')} : ${w.what}`} onClick={() => setAdding(w)}>
                    {t('matChoose')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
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
      {materials && planned && toPrepare.length > 0 && bookable && <p className="mt-1 max-w-prose text-muted">{t('actPrepareHint')}</p>}
      {materials && planned && toPrepare.length > 0 && !bookable && <p className="text-muted">{t('actTooLong')}</p>}
      {prepares && planned && !adding && (
        <button type="button" className={`${buttonSecondary} mt-3`} onClick={() => setAdding(true)}>
          <Icon name="plus" />
          {t('matAdd')}
        </button>
      )}
      {prepares && planned && adding && (
        <>
          <AddLine
            key={typeof adding === 'object' ? adding.what : ''}
            start={typeof adding === 'object' ? adding : undefined}
            items={items}
            units={units}
            busy={busy}
            money={leads}
            onAdd={(line, cost) =>
              run(() => addMaterial(uid, activity.id, { line, cost })).then((ok) => {
                if (ok && typeof adding === 'object') setAdding(false)
                return ok
              })
            }
          />
          <button type="button" className="text-link" onClick={() => setAdding(false)}>
            {t('matClose')}
          </button>
        </>
      )}
    </section>
  )
}

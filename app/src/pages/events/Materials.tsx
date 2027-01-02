import { AddLine, FromForm, PriceForm, usePickable, addMaterial, Wanted, same } from './MaterialForms'
import { doc, getDoc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { isLive } from '../../activities/model'
import { today } from '../../attendance/model'
import { addLine, lineId, removeLine, type Activity, type Line } from '../../data/activities'
import { bookLoan, calendarRef, collectLoan, createNeed, loansPath, needsPath, returnLoan } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import { dayNumber, freeOn, MAX_LOAN_DAYS, span, type Calendar } from '../../inventory/calendar'
import { fromStored, toStored, type Item } from '../../inventory/model'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { useQuantity, fill } from '../inventory/format'
import { card, chip, unitNames } from '../inventory/labels'
import { Refusal, useAction } from '../../layout/action'
import { LateWarning } from '../inventory/LoanPanel'
import { leadsActivity, preparesActivity, seesMoney, type Active } from './shared'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'
import { removeRecord, saveRecord, watchRecords } from '../../data/children'
import { CURRENCIES, type Currency } from '../../data/registrations'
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

/** The checklist. Stock only moves through reservations, requests, hand-overs and returns. */
export function Materials({ session, activity, flat, wanted = [] }: { session: Active; activity: Activity; flat?: boolean; wanted?: Wanted[] }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const { busy, error, run } = useAction()
  const [failed, setFailed] = useState<string[]>([])
  const { units, items } = usePickable(session)
  const uid = session.identity.uid
  const unitId = activity.unitId ?? ''
  const leads = leadsActivity(session, activity)
  const prepares = preparesActivity(session, activity)
  // Followed live only while it can matter: past activities would add reads for nothing.
  const recent = isLive(activity.state) || dayNumber(today()) - dayNumber(activity.toDate) <= 30
  const handlesStock = leads && recent
  const statuses = useStatuses(activity, handlesStock)
  const planned = isLive(activity.state)
  const money = useMoney()
  const pays = seesMoney(session, activity)
  const [costs, setCosts] = useState<BudgetLine[]>([])
  const [editingLine, setEditingLine] = useState<string | null>(null)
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
              const state = cost ? t(cost.actual === null ? 'matToBuy' : 'matBought') : handlesStock && line.itemId ? t(status) : ''
              const tone = status === 'actRefused' ? 'bg-negative text-white' : 'bg-canvas'
              return (
                <SwipeRow key={line.key} rowClassName={`border-l-4 ${TONES[group.kind][1]}`} name={line.what} disabled={busy} onEdit={(cost ? leads : !line.itemId && prepares && planned) ? () => setEditingLine(line.key) : undefined} onRemove={removable ? () => drop(line, cost) : undefined} className="bg-white py-2 pl-2">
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
                      {handlesStock && planned && item && !loan && !asked && (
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
                        <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary" aria-label={`${t('edit')} : ${line.what}`} onClick={() => setEditingLine(line.key)}>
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
                  {!cost && !line.itemId && editingLine === line.key && (
                    <FromForm
                      value={line.from ?? ''}
                      busy={busy}
                      onCancel={() => setEditingLine(null)}
                      onSave={(from) =>
                        void run(async () => {
                          const { from: _, ...rest } = line
                          await removeLine(activity.id, line)
                          await addLine(activity.id, from ? { ...rest, from } : rest)
                        }).then((ok) => ok && setEditingLine(null))
                      }
                    />
                  )}
                  {cost && editingLine === line.key && (
                    <PriceForm cost={cost} busy={busy} onCancel={() => setEditingLine(null)} onSave={(next) => void run(() => saveRecord(uid, activity.id, 'budget', next)).then((ok) => ok && setEditingLine(null))} />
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
      {handlesStock && (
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
      {handlesStock && planned && toPrepare.length > 0 && bookable && <p className="mt-1 max-w-prose text-muted">{t('actPrepareHint')}</p>}
      {handlesStock && planned && toPrepare.length > 0 && !bookable && <p className="text-muted">{t('actTooLong')}</p>}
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

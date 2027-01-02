import { useEffect, useState } from 'react'
import { BackLink } from '../../layout/BackLink'
import { Icon } from '../../layout/Icon'
import { confirmDelete } from '../../layout/toast'
import { today } from '../../attendance/model'
import { useConfig } from '../../config/config'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { isCp, isManager, leadsUnits } from '../../auth/model'
import { loadEntries, type Entry } from '../../data/catalogs'
import { addCheck, loadChecks, loadMoves, loadUnitNames, manages, watchCalendar, watchItem, watchLoans } from '../../data/inventory'
import { checkOut, logStock, setActive, updateDetails } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { dayNumber, firstShortage, isoDay, type Calendar } from '../../inventory/calendar'
import { CONDITIONS, fromStored, isOut, isOverdue, onLoan, outstanding, toStored, type Check, type Condition, type Item, type Loan, type Move } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { PageTitle } from '../Page'
import { Chips } from './Chips'
import { fill, quantityField, useQuantity } from './format'
import { ItemForm } from './ItemForm'
import { card, CONDITION_KEYS, ITEM_CONDITION_KEYS, KIND_KEYS, unitNames } from './labels'
import { MoveList } from './MoveList'
import { Photo } from './Photo'
import { Refusal, useAction } from '../../layout/action'
import { LateWarning, LoanRow, TakeForm, useOperation } from './LoanPanel'
import { QuickLog } from './QuickLog'
import { Loading } from '../../layout/States'

function CheckForm({ item, busy, onCheck }: {
  item: Item
  busy: boolean
  onCheck: (check: Pick<Check, 'condition' | 'countedQty' | 'note'>) => Promise<boolean>
}) {
  const { t } = useI18n()
  const [countedQty, setCounted] = useState(item.available)
  const [condition, setCondition] = useState<Condition>(item.damaged > 0 ? 'damaged' : 'good')
  const [note, setNote] = useState('')

  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        void onCheck({ countedQty, condition, note }).then((ok) => ok && setNote(''))
      }}
    >
      <label>
        {t('invCounted')}
        <input {...quantityField(item.measure, 0)} className={field} value={countedQty} onChange={(e) => setCounted(Number(e.target.value))} />
      </label>
      <label>
        {t('invCondition')}
        <select className={field} value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {t(CONDITION_KEYS[c])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('invNote')}
        <input maxLength={200} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="sm:col-span-3">
        <button type="submit" className={buttonPrimary} disabled={busy}>
          {t('invSaveCheck')}
        </button>
      </div>
    </form>
  )
}

type Panel = 'update' | 'take' | null

export function ItemDetail() {
  const { itemId = '' } = useParams()
  const { session } = useAuth()
  const { hash } = useLocation()
  const { language, t } = useI18n()
  const quantity = useQuantity()
  const { features } = useConfig()
  const [names, setNames] = useState<{ units: Unit[]; categories: Entry[] } | null>(null)
  const [item, setItem] = useState<Item | null | undefined>(undefined)
  const [loans, setLoans] = useState<Loan[]>([])
  const [history, setHistory] = useState<{ moves: Move[]; checks: Check[] }>({ moves: [], checks: [] })
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(useLocation().state?.edit === true)
  const [panel, setPanel] = useState<Panel>(null)
  const [checked, setChecked] = useState(0)
  const [calendar, setCalendar] = useState<Calendar | null>(null)

  // The item and its loans follow the database, so what others change appears by itself.
  useEffect(() => {
    if (session.status !== 'active') return
    const fail = () => setFailed(true)
    Promise.all([loadUnitNames(session), loadEntries('inventoryCategories')]).then(
      ([units, categories]) => setNames({ units, categories }),
      fail,
    )
    const stops = [watchItem(itemId, setItem, fail), watchLoans(session, setLoans, fail)]
    // A CP has no business with the calendar, and may not read it.
    if (!isCp(session)) stops.push(watchCalendar(itemId, setCalendar, () => setCalendar({})))
    return () => stops.forEach((stop) => stop())
  }, [session, itemId])

  useEffect(() => {
    if (session.status !== 'active' || !item) return
    const fail = () => setFailed(true)
    Promise.all([loadMoves(session, item), loadChecks(session, item)]).then(([moves, checks]) => setHistory({ moves, checks }), fail)
  }, [session, item, checked])

  const { error, busy, run } = useAction()
  const once = useOperation()

  if (session.status !== 'active') return null
  // A refused read means the item is outside this person's scope.
  if (failed || item === null) return <PageTitle title={t('pageNotFound')} />
  if (!item || !names) return <Loading />

  const { units, categories } = names
  const { moves, checks } = history
  const uid = session.identity.uid
  const manager = isManager(session)
  const owns = manages(session, item)
  const leader = leadsUnits(session)
  const myUnits = session.access?.unitIds ?? []
  const groupStock = item.unitIds.length === 0
  const owner = groupStock ? t('invGroupStock') : unitNames(units, item.unitIds)
  const activeUnits = units.filter((u) => u.active)
  // Who it can be handed to: no request is needed for one's own, shared or group equipment.
  const takers = item.subUnitId ? [] : activeUnits.filter((u) => (manager && owns && (groupStock || item.unitIds.includes(u.id))) || (leader && myUnits.includes(u.id) && (item.unitIds.includes(u.id) || groupStock)))
  const out = loans.filter((l) => l.itemId === item.id && isOut(l))
  const reservations = loans.filter((l) => l.itemId === item.id && l.state === 'reserved')
  const overdue = out.filter((l) => isOverdue(l, today())).reduce((sum, l) => sum + toStored(outstanding(l)), 0)
  // Damage or loss since booking can leave less than was promised.
  const shortage = firstShortage(calendar ?? {}, toStored(item.total) - toStored(item.damaged), dayNumber(today()))
  const mayAsk = !item.subUnitId && item.active && (manager || leader) && !myUnits.some((id) => item.unitIds.includes(id)) && (groupStock ? item.needsApproval : item.lendable)
  const date = (value: number) => new Date(value).toLocaleDateString(dateLocale(language))
  const day = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(dateLocale(language))
  // What a person looking for it wants to know first.
  const dueBack = out.map((l) => l.expectedReturnAt).filter((d) => d !== null).sort()[0]
  const lastUse = moves.find((m) => m.type === 'use' || m.type === 'checkout')
  const facts: [string, string][] = [
    [t('invNowWith'), out.length ? [...new Set(out.map((l) => unitNames(units, [l.borrowerUnitId])))].join(', ') : item.location],
    [t('invLocation'), out.length ? item.location : ''],
    [t('invDueBack'), dueBack ? day(dueBack) : ''],
    [t('invResponsible'), item.responsible],
    [t('invCode'), item.code],
    [t('invCondition'), item.kind === 'reusable' ? t(ITEM_CONDITION_KEYS[item.condition]) : ''],
    [t('invExpiry'), item.expiryDate ? day(item.expiryDate) : ''],
    [t('invMinStock'), item.minStock ? quantity(item.minStock, item.measure) : ''],
    [t('invLastUse'), lastUse ? [date(lastUse.date), lastUse.unitId ? unitNames(units, [lastUse.unitId]) : lastUse.actorName].join(' · ') : ''],
    [t('invLastCheck'), checks[0] ? date(checks[0].date) : ''],
  ]
  const lent = onLoan(item)
  const actions: { panel: Exclude<Panel, null>; label: string }[] = !item.active
    ? []
    : [
        ...(owns ? [{ panel: 'update' as const, label: t('invLog') }] : []),
        ...(takers.length > 0 && item.available > 0 ? [{ panel: 'take' as const, label: `${t('invCheckOut')} : ${item.name}` }] : []),
      ]

  return (
    <>
      <BackLink to="/inventory">
        ← {t('invBack')}
      </BackLink>
      <PageTitle title={item.name} />
      <p className="-mt-4 mb-4 text-sm text-muted">
        {categories.find((c) => c.id === item.categoryId)?.label[language]} · {t(KIND_KEYS[item.kind])} · {fill(t('invFrom'), { owner })}
      </p>

      {owns && !editing && (
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" className={buttonSecondary} onClick={() => setEditing(true)}>
            <Icon name="edit" />
            {t('invEdit')}
          </button>
          {item.active && (
            <button type="button" className="btn-danger" disabled={busy || lent > 0} onClick={() => confirmDelete(item.name, run, () => setActive(db, uid, item, false), () => setActive(db, uid, item, true))}>
              <Icon name="trash" />
              {t('actRemove')}
            </button>
          )}
          {item.active && lent > 0 && <p className="w-full text-muted">{t('invDeleteLent')}</p>}
        </div>
      )}
      {owns && editing && (
        <ItemForm
          item={item}
          categories={categories}
          units={activeUnits}
          manager={manager}
          onCancel={() => setEditing(false)}
          onSave={async (details) => {
            await updateDetails(db, uid, item.id, details)
            setEditing(false)
          }}
        />
      )}

      <section className={card}>
        {features.inventoryPhotos && <Photo key={item.id} itemId={item.id} name={item.name} uid={uid} editable={owns && item.active} />}
        <p className="text-3xl font-bold">{fill(t('invAvailableBig'), { quantity: quantity(item.available, item.measure) })}</p>
        <p className="mb-2 text-muted">
          {fill(t('invOutOf'), { quantity: quantity(item.total, item.measure) })}
          {lent > 0 && ` · ${t('invOnLoan')} : ${quantity(lent, item.measure)}`}
          {item.damaged > 0 && ` · ${t('invDamaged')} : ${quantity(item.damaged, item.measure)}`}
        </p>
        <Chips item={item} />
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {facts
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
        </dl>
        <p className="mt-2 text-muted">{fill(t('invUpdatedOn'), { date: date(item.updatedAt) })}</p>
      </section>

      <Refusal error={error} />

      {shortage !== null && (
        <p role="alert" className={`${card} font-semibold text-negative`}>
          {fill(t('invShortage'), { date: day(isoDay(shortage)) })}
        </p>
      )}
      {mayAsk && (
        <Link to={`/inventory?tab=borrow&ask=${item.id}`} className={`${buttonPrimary} mb-4 inline-flex items-center text-sm`}>
          {t('invAskFor')}
        </Link>
      )}
      {reservations.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-base font-bold">{t('invReservations')}</h2>
          <ul>
            {reservations.map((l) => (
              <LoanRow key={l.id} loan={l} units={units} items={[item]} busy={busy} run={run} link={false} />
            ))}
          </ul>
        </section>
      )}

      {out.length > 0 && (
        <section className={card}>
          <h2 className="mb-2 text-base font-bold">{t('invWhereIs')}</h2>
          <ul>
            {out.map((l) => (
              <LoanRow key={l.id} loan={l} units={units} items={[item]} busy={busy} run={run} link={false} />
            ))}
          </ul>
        </section>
      )}

      {/* Shown once the calendar has arrived: without it everything out would look late. */}
      {calendar && <LateWarning item={item} calendar={calendar} known={fromStored(overdue)} />}

      {actions.length > 0 && (
        <section className={card}>
          {/* One thing at a time: choose what to do, then only that form is shown. */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {actions.map((a) => (
              <button
                key={a.panel}
                type="button"
                aria-expanded={panel === a.panel}
                className={panel === a.panel ? buttonPrimary : buttonSecondary}
                onClick={() => setPanel(panel === a.panel ? null : a.panel)}
              >
                {a.label}
              </button>
            ))}
          </div>
          {actions.some((a) => a.panel === panel) && (
            <div className="mt-4">
              {panel === 'update' && (
                <QuickLog item={item} busy={busy} onLog={(type, q, note, expiry) => run(() => once([item.id, type, q, note, expiry], (op) => logStock(db, uid, item.id, type, q, note, expiry, op)))} />
              )}
              {panel === 'take' && (
                <TakeForm
                  item={item.name}
                  measure={item.measure}
                  max={item.available}
                  // A unit's own equipment normally goes to that unit, so it comes first.
                  units={[...takers].sort((a, b) => Number(item.unitIds.includes(b.id)) - Number(item.unitIds.includes(a.id)))}
                  busy={busy}
                  onSubmit={async (unitId, q, expected) => {
                    const ok = await run(() => once(['take', item.id, unitId, q, expected], (op) => checkOut(db, uid, item.id, unitId, q, expected, op)))
                    if (ok) setPanel(null)
                    return ok
                  }}
                />
              )}
            </div>
          )}
        </section>
      )}

      {(owns || (isCp(session) && myUnits.some((id) => item.unitIds.includes(id)))) && (
        <details className={card} open={isCp(session) && !owns}>
          <summary className="min-h-11 cursor-pointer content-center font-bold">{t('invCheckNow')}</summary>
          <CheckForm
            item={item}
            busy={busy}
            onCheck={async (check) => {
              const ok = await run(() => addCheck(session, item, check))
              if (ok) setChecked((n) => n + 1)
              return ok
            }}
          />
          <ul className="mt-3">
            {checks.map((c) => (
              <li key={c.id} className="border-t border-line py-2">
                {date(c.date)} · {t('invCounted')} : <strong>{quantity(c.countedQty, item.measure)}</strong> · {t(CONDITION_KEYS[c.condition])}
                {c.note && ` · ${c.note}`}
              </li>
            ))}
          </ul>
        </details>
      )}

      {moves.length > 0 && (
        <details className={card} id="history" open={hash === '#history'}>
          <summary className="min-h-11 cursor-pointer content-center font-bold">{t('invHistory')}</summary>
          <MoveList moves={moves} units={units} measureOf={() => item.measure} />
        </details>
      )}

    </>
  )
}

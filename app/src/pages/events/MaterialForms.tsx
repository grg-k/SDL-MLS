import { isCp } from '../../auth/model'
import { useEffect, useState, type KeyboardEvent } from 'react'
import { addLine, newLineKey, type Line } from '../../data/activities'
import { loadLendable, loadUnitNames, watchItems } from '../../data/inventory'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { type Item } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { quantityField } from '../inventory/format'
import { unitNames } from '../inventory/labels'
import { type Active } from './shared'
import { saveRecord } from '../../data/children'
import { CURRENCIES, fromMinor, toMinor, type Currency } from '../../data/registrations'
import type { BudgetLine } from '../../activities/plan'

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
export const same = (a: string, b: string) => plain(a).includes(plain(b)) || plain(b).includes(plain(a))

export function AddLine({ start, items, units, busy, money, onAdd }: { start?: Wanted; items: Item[]; units: Unit[]; busy: boolean; money: boolean; onAdd: (line: Line, cost: Cost | null) => Promise<boolean> }) {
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
    const line = { key: newLineKey(), itemId: item?.id ?? null, what: name, quantity: Number(quantity), ...(source === 'bring' && from.trim() ? { from: from.trim() } : {}) }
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
export function FromForm({ value, busy, onSave, onCancel }: { value: string; busy: boolean; onSave: (from: string) => void; onCancel: () => void }) {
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
export function usePickable(session: Active) {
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
  const { units, items } = usePickable(session)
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
export function PriceForm({ cost, busy, onSave, onCancel }: { cost: BudgetLine; busy: boolean; onSave: (line: BudgetLine) => void; onCancel: () => void }) {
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

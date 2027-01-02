import { useState } from 'react'
import { needKey, shoppingList, type Ingredient, type Meal } from '../../activities/plan'
import { useCatalog } from '../../activities/useKinds'
import { addLine, newActivityId, type Activity } from '../../data/activities'
import { removeRecord, saveRecord } from '../../data/children'
import { CURRENCIES, fromMinor, toMinor, type Currency } from '../../data/registrations'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { MEASURES, type Item, type Measure } from '../../inventory/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill, useQuantity } from '../inventory/format'
import { MEASURE_KEYS } from '../inventory/labels'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { downloadCsv } from '../members/download'
import { card } from '../Page'
import { RecordForm, useDays, useMoney } from './fields'
import { leadsActivity, type Active } from './shared'
import { useList } from './useRecords'
import { useStock } from './useStock'
import { Failure, Loading } from '../../layout/States'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'
import { Icon } from '../../layout/Icon'

const MEALS: [string, MessageKey][] = [['breakfast', 'menBreakfast'], ['lunch', 'menLunch'], ['snack', 'menSnack'], ['dinner', 'menDinner']]
type Draft = Omit<Meal, 'id'> & { id?: string }
const INGREDIENT: Ingredient = { name: '', measure: 'kg', perPerson: 0, unitCost: 0, currency: 'USD', itemId: null }

function Rows({ rows, items, onChange }: { rows: Ingredient[]; items: Item[]; onChange: (rows: Ingredient[]) => void }) {
  const { t } = useI18n()
  const edit = (i: number, part: Partial<Ingredient>) => onChange(rows.map((r, n) => (n === i ? { ...r, ...part } : r)))
  return (
    <fieldset className="sm:col-span-2">
      <legend className="font-semibold">{t('menIngredients')}</legend>
      {rows.map((row, i) => (
        <div key={i} className="mt-2 grid gap-2 border-t border-line pt-2 sm:grid-cols-6">
          <label className="sm:col-span-2">
            {t('menStock')}
            <select
              className={field}
              value={row.itemId ?? ''}
              onChange={(e) => {
                const item = items.find((x) => x.id === e.target.value)
                edit(i, item ? { itemId: item.id, name: item.name, measure: item.measure } : { itemId: null })
              }}
            >
              <option value="">{t('invSomethingElse')}</option>
              {items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            {t('invName')}
            <input required maxLength={60} className={field} value={row.name} onChange={(e) => edit(i, { name: e.target.value })} />
          </label>
          <label>
            {t('menPerPerson')}
            <input required type="number" min={0} step="0.001" className={field} value={row.perPerson || ''} onChange={(e) => edit(i, { perPerson: Number(e.target.value) })} />
          </label>
          <label>
            {t('menMeasure')}
            <select className={field} disabled={!!row.itemId} value={row.measure} onChange={(e) => edit(i, { measure: e.target.value as Measure })}>
              {MEASURES.map((m) => (
                <option key={m} value={m}>
                  {t(MEASURE_KEYS[m])}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            {t('menUnitCost')}
            <input
              type="number"
              min={0}
              step={row.currency === 'LBP' ? 1 : 0.01}
              className={field}
              value={row.unitCost ? fromMinor(row.unitCost, row.currency) : ''}
              onChange={(e) => edit(i, { unitCost: toMinor(Number(e.target.value), row.currency) })}
            />
          </label>
          <label>
            {t('actCurrency')}
            <select
              className={field}
              value={row.currency}
              onChange={(e) => {
                const currency = e.target.value as Currency
                // The figure typed stays; only its currency changes.
                edit(i, { currency, unitCost: toMinor(fromMinor(row.unitCost, row.currency), currency) })
              }}
            >
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <button type="button" className="inline-flex size-12 items-center justify-center self-end rounded-lg text-muted hover:bg-negative-soft hover:text-negative" aria-label={t('actRemove')} onClick={() => onChange(rows.filter((_, n) => n !== i))}>
            <Icon name="trash" className="size-5" />
          </button>
        </div>
      ))}
      {rows.length < 30 && (
        <button type="button" className={`${buttonSecondary} mt-2`} onClick={() => onChange([...rows, INGREDIENT])}>
          {t('menAddIngredient')}
        </button>
      )}
    </fieldset>
  )
}

export function Menu({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const money = useMoney()
  const quantity = useQuantity()
  const days = useDays(activity)
  const items = useStock(session).filter((i) => i.kind === 'consumable')
  const extra = useCatalog('mealTypes')
  const { list, failed } = useList(activity.id, 'meals')
  const [editing, setEditing] = useState<Draft | null>(null)
  const { busy, error, run } = useAction()
  const leads = leadsActivity(session, activity)
  const kinds = [...MEALS.map(([id, key]) => ({ id, label: t(key) })), ...extra.options]
  const kindName = (id: string) => kinds.find((k) => k.id === id)?.label ?? extra.label(id)
  const order = (id: string) => kinds.findIndex((k) => k.id === id)

  if (failed) return <Failure />
  if (!list) return <Loading />

  const meals = list.map((m) => ({ ...m, day: Math.min(m.day, days.length - 1) })).sort((a, b) => a.day - b.day || order(a.mealType) - order(b.mealType))
  const shopping = shoppingList(meals, activity.count)
  const listed = new Set(activity.lines.map(needKey))
  const unlisted = shopping.filter((r) => r.itemId && r.quantity > 0 && !listed.has(r.itemId))
  const set = (part: Partial<Draft>) => setEditing((d) => d && { ...d, ...part })
  const save = async (d: Draft) => {
    const meal = { ...d, dish: d.dish.trim(), ingredients: d.ingredients.map((i) => ({ ...i, name: i.name.trim() })).filter((i) => i.name) }
    if (await run(() => saveRecord(session.identity.uid, activity.id, 'meals', meal))) setEditing(null)
  }
  const costText = (cost: Record<Currency, number>) => CURRENCIES.filter((c) => cost[c] > 0).map((c) => money(cost[c], c)).join(' + ')
  const exportShopping = () =>
    downloadCsv(`${activity.title} - ${t('menShopping')}.csv`, [
      [t('invName'), t('invQuantity'), t('menMeasure'), ...CURRENCIES.map((c) => `${t('budEstimated')} ${c}`)],
      ...shopping.map((r) => [r.name, String(r.quantity), t(MEASURE_KEYS[r.measure]), ...CURRENCIES.map((c) => String(fromMinor(r.cost[c], c)))]),
    ])

  return (
    <>
      <p className="mb-3 text-sm text-muted">{fill(t('menPeople'), { n: String(activity.count) })}</p>
      {editing ? (
        <RecordForm busy={busy} error={error} onSubmit={() => void save(editing)} onCancel={() => setEditing(null)}>
          <label>
            {t('prgDay')}
            <select className={field} value={editing.day} onChange={(e) => set({ day: Number(e.target.value) })}>
              {days.map((d) => (
                <option key={d.day} value={d.day}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('menMeal')}
            <select className={field} value={editing.mealType} onChange={(e) => set({ mealType: e.target.value })}>
              {kinds.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('menDish')}
            <input required maxLength={80} className={field} value={editing.dish} onChange={(e) => set({ dish: e.target.value })} />
          </label>
          <label>
            {t('menCount')} ({t('invOptional')})
            <input
              type="number"
              min={0}
              max={2000}
              step={1}
              className={field}
              placeholder={String(activity.count)}
              value={editing.people ?? ''}
              onChange={(e) => set({ people: e.target.value === '' ? null : Number(e.target.value) })}
            />
          </label>
          <Rows rows={editing.ingredients} items={items} onChange={(ingredients) => set({ ingredients })} />
        </RecordForm>
      ) : (
        leads && (
          <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setEditing({ day: 0, mealType: 'lunch', dish: '', people: null, ingredients: [] })}>
            {t('menAdd')}
          </button>
        )
      )}
      <Refusal error={editing ? null : error} />
      {meals.length === 0 && <p className={card}>{t('menNone')}</p>}
      {days.map(({ day, label }) => {
        const today = meals.filter((m) => m.day === day)
        if (today.length === 0) return null
        return (
          <section key={day} className={card}>
            <h2 className="mb-1 text-base font-bold first-letter:uppercase">{label}</h2>
            <ul>
              {today.map((m) => (
                <SwipeRow key={m.id} name={m.dish} disabled={busy} onEdit={leads && !editing ? () => setEditing(m) : undefined} onRemove={leads && !editing ? () => confirmDelete(m.dish, run, () => removeRecord(activity.id, 'meals', m.id), () => saveRecord(session.identity.uid, activity.id, 'meals', m)) : undefined} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">
                    <strong>
                      {kindName(m.mealType)} : {m.dish}
                    </strong>
                    <span className="block text-muted">
                      {fill(t('menFor'), { n: String(m.people ?? activity.count) })}
                      {m.ingredients.length > 0 && ` · ${m.ingredients.map((i) => i.name).join(', ')}`}
                    </span>
                  </span>
                  {leads && !editing && (
                    <>
                      <button type="button" className={`pointer-coarse:hidden ${buttonSecondary}`} onClick={() => setEditing(m)}>
                        {t('edit')}
                      </button>
                      <button type="button" className={buttonSecondary} onClick={() => setEditing({ ...m, id: undefined })}>
                        {t('prgCopy')}
                      </button>
                      <button
                        type="button"
                        className="pointer-coarse:hidden btn-danger"
                        disabled={busy}
                        onClick={() => confirmDelete(m.dish, run, () => removeRecord(activity.id, 'meals', m.id), () => saveRecord(session.identity.uid, activity.id, 'meals', m))}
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
      {shopping.length > 0 && (
        <section className={card}>
          <h2 className="mb-1 text-base font-bold">{t('menShopping')}</h2>
          <ul>
            {shopping.map((r) => {
              const item = items.find((i) => i.id === r.itemId)
              return (
                <li key={r.key} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
                  <span>
                    <strong>
                      {r.name} : {quantity(r.quantity, r.measure)}
                    </strong>
                    {item && (
                      <span className={`block ${item.available < r.quantity ? 'text-negative' : 'text-muted'}`}>
                        {fill(t('menInStock'), { quantity: quantity(item.available, item.measure) })}
                      </span>
                    )}
                  </span>
                  <span>{costText(r.cost)}</span>
                </li>
              )
            })}
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonSecondary} onClick={exportShopping}>
              {t('actExport')}
            </button>
            {leads && activity.unitId !== null && unlisted.length > 0 && (
              <button
                type="button"
                className={buttonSecondary}
                disabled={busy || activity.lines.length >= 40}
                onClick={() =>
                  void run(async () => {
                    for (const r of unlisted.slice(0, 40 - activity.lines.length)) {
                      await addLine(activity.id, { key: newActivityId().slice(0, 8), itemId: r.itemId, what: r.name, quantity: r.quantity })
                    }
                  })
                }
              >
                {t('menToList')}
              </button>
            )}
          </div>
          <p className="mt-2 text-muted">{t('menStockHint')}</p>
        </section>
      )}
    </>
  )
}

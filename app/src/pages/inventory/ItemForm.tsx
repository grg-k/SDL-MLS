import { useState, type FormEvent } from 'react'
import type { Entry } from '../../data/catalogs'
import { useI18n } from '../../i18n/i18n'
import { isWhole, ITEM_CONDITIONS, KINDS, MEASURES, onLoan, type Item, type ItemCondition, type ItemDetails, type Kind, type Measure } from '../../inventory/model'
import type { SubUnit, Unit } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { quantityField } from './format'
import { card, ITEM_CONDITION_KEYS, KIND_KEYS, MEASURE_KEYS } from './labels'

const check = 'flex min-h-11 items-center gap-2'

/** Adds an item (with a first quantity) or edits its description. */
export function ItemForm({ item, categories, units, manager, patrol, onSave, onCancel }: {
  item?: Item
  categories: Entry[]
  /** For a manager every unit; otherwise the person's own. */
  units: Unit[]
  manager: boolean
  /** A CP's sous-unités, when the thing is a patrouille's own. */
  patrol?: SubUnit[]
  onSave: (details: ItemDetails, quantity: number) => Promise<void>
  onCancel: () => void
}) {
  const { language, t } = useI18n()
  const choices = categories.filter((c) => c.active || c.id === item?.categoryId)
  const [details, setDetails] = useState<ItemDetails>(
    item ?? {
      name: '',
      categoryId: choices[0]?.id ?? '',
      unitIds: patrol ? [patrol[0]!.unitId] : manager ? [] : units.slice(0, 1).map((u) => u.id),
      subUnitId: patrol?.[0]!.id ?? null,
      kind: 'reusable',
      measure: 'piece',
      condition: 'good',
      code: '',
      responsible: '',
      lendable: false,
      needsApproval: false,
      minStock: 0,
      location: '',
      expiryDate: null,
      active: true,
    },
  )
  const [quantity, setQuantity] = useState(1)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<ItemDetails>) => setDetails((d) => ({ ...d, ...patch }))
  const toggle = (id: string) =>
    set({ unitIds: details.unitIds.includes(id) ? details.unitIds.filter((u) => u !== id) : [...details.unitIds, id] })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setFailed(false)
    try {
      // The form may be given a whole item, so only the editable fields are passed on.
      const { name, categoryId, unitIds, subUnitId, kind, measure, condition, code, responsible, lendable, needsApproval, minStock, location, expiryDate, active } = details
      await onSave(
        {
          name, categoryId, unitIds, subUnitId, kind, measure, condition, code, responsible, minStock, location, expiryDate, active,
          // Each setting only means something for one sort of ownership.
          lendable: !subUnitId && unitIds.length > 0 && lendable,
          needsApproval: unitIds.length === 0 && needsApproval,
        },
        // A marked object is one object.
        code.trim() ? Math.min(1, quantity) : quantity,
      )
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <form className={`${card} grid gap-3 sm:grid-cols-2`} onSubmit={(e) => void submit(e)}>
      <label>
        {t('invName')}
        <input required maxLength={80} className={field} value={details.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <label>
        {t('invCategory')}
        <select required className={field} value={details.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label[language]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('invKind')}
        <select
          className={field}
          disabled={!!item}
          value={details.kind}
          onChange={(e) => {
            const kind = e.target.value as Kind
            set(kind === 'consumable' ? { kind, condition: 'good', code: '' } : { kind, expiryDate: null })
          }}
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(KIND_KEYS[k])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('invMeasure')}
        {/* Changing it later would change the meaning of every past figure. */}
        <select
          className={field}
          disabled={!!item || details.code !== ''}
          value={details.measure}
          onChange={(e) => {
            const measure = e.target.value as Measure
            set({ measure, ...(isWhole(measure) ? { minStock: Math.round(details.minStock) } : {}) })
            if (isWhole(measure)) setQuantity(Math.round(quantity))
          }}
        >
          {MEASURES.map((m) => (
            <option key={m} value={m}>
              {t(MEASURE_KEYS[m])}
            </option>
          ))}
        </select>
      </label>
      {!item && !details.code && (
        <label>
          {t('invQuantity')}
          <input {...quantityField(details.measure, 0)} className={field} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))} />
        </label>
      )}
      <label>
        {t('invMinStock')}
        <input {...quantityField(details.measure, 0)} className={field} value={details.minStock} onChange={(e) => set({ minStock: Number(e.target.value) })} />
      </label>
      <label>
        {t('invLocation')}
        <input maxLength={80} className={field} value={details.location} onChange={(e) => set({ location: e.target.value })} />
      </label>
      {details.kind === 'consumable' ? (
        <label>
          {t('invExpiry')} ({t('invOptional')})
          <input type="date" className={field} value={details.expiryDate ?? ''} onChange={(e) => set({ expiryDate: e.target.value || null })} />
        </label>
      ) : (
        <>
          <label>
            {t('invCondition')}
            <select className={field} value={details.condition} onChange={(e) => set({ condition: e.target.value as ItemCondition })}>
              {ITEM_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {t(ITEM_CONDITION_KEYS[c])}
                </option>
              ))}
            </select>
          </label>
          {details.measure === 'piece' && (!item || item.total <= 1) && (
            <label>
              {t('invCode')} ({t('invOptional')})
              <input maxLength={40} className={field} value={details.code} onChange={(e) => set({ code: e.target.value })} />
              <span className="text-muted">{t('invCodeHelp')}</span>
            </label>
          )}
        </>
      )}
      <label>
        {t('invResponsible')} ({t('invOptional')})
        <input maxLength={80} className={field} value={details.responsible} onChange={(e) => set({ responsible: e.target.value })} />
      </label>
      {!item && patrol && patrol.length > 1 && (
        <label>
          {t('invOwner')}
          <select className={field} value={details.subUnitId ?? ''} onChange={(e) => set({ subUnitId: e.target.value })}>
            {patrol.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!item && manager && units.length > 0 ? (
        <fieldset className="sm:col-span-2">
          <legend className="font-semibold">{t('invOwners')}</legend>
          <p className="text-muted">{t('invOwnersHelp')}</p>
          <div className="flex flex-wrap gap-x-4">
            {units.map((u) => (
              <label key={u.id} className={check}>
                <input type="checkbox" className="size-5" checked={details.unitIds.includes(u.id)} onChange={() => toggle(u.id)} />
                {u.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        !item &&
        units.length > 1 && (
          <label>
            {t('invOwner')}
            <select className={field} value={details.unitIds[0]} onChange={(e) => set({ unitIds: [e.target.value] })}>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        )
      )}
      {details.subUnitId ? null : details.unitIds.length > 0 ? (
        <label className={`${check} sm:col-span-2`}>
          <input type="checkbox" className="size-5" checked={details.lendable} onChange={(e) => set({ lendable: e.target.checked })} />
          {t('invLendable')}
        </label>
      ) : (
        <label className={`${check} sm:col-span-2`}>
          <input type="checkbox" className="size-5" checked={details.needsApproval} onChange={(e) => set({ needsApproval: e.target.checked })} />
          {t('invNeedsApproval')}
        </label>
      )}
      {item && (
        <label className={`${check} sm:col-span-2`}>
          <input type="checkbox" className="size-5" checked={!details.active} disabled={onLoan(item) > 0} onChange={(e) => set({ active: !e.target.checked })} />
          {t('invArchive')}
        </label>
      )}
      <p role="alert" className="font-semibold text-negative empty:hidden sm:col-span-2">
        {failed && t('genericError')}
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy || !details.name.trim() || !details.categoryId}>
          {t('save')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

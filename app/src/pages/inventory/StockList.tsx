import { useState } from 'react'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'
import { Icon } from '../../layout/Icon'
import { Sections } from '../../members/SectionList'
import { type Section } from '../../members/sections'
import { Link, useNavigate } from 'react-router-dom'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { useConfig } from '../../config/config'
import type { Entry } from '../../data/catalogs'
import { manages } from '../../data/inventory'
import { logStock, setActive } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { isOut, KINDS, needsAttention, outstanding, type Item, type Kind, type Loan, onLoan } from '../../inventory/model'
import { fold, type Unit } from '../../members/model'
import { buttonSecondary, field } from '../AuthScreen'
import { downloadCsv } from '../members/download'
import { Chips } from './Chips'
import { fill, useQuantity } from './format'
import { card, ITEM_CONDITION_KEYS, KIND_KEYS, MEASURE_KEYS, unitNames } from './labels'
import { useOperation } from './LoanPanel'
import { QuickLog } from './QuickLog'
import { Thumb } from './Thumb'

const iconButton = 'inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-primary-soft hover:text-primary'

/** One stock (the units' or the group's) as a list that can be updated in place. */
export function StockList({ items, units, categories, busy, run, filename, loans, split }: {
  items: Item[]
  units: Unit[]
  categories: Entry[]
  busy: boolean
  run: (action: () => Promise<unknown>) => Promise<boolean>
  filename: string
  loans: Loan[]
  /** Cuts the list into headed sections. */
  split?: (items: Item[]) => Section<Item>[]
}) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const quantity = useQuantity()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [kind, setKind] = useState<Kind | ''>('')
  const [filter, setFilter] = useState<'active' | 'attention' | 'archived'>('active')
  // The item whose stock is being updated, straight from the list.
  const [updating, setUpdating] = useState('')
  const { features } = useConfig()
  const once = useOperation()
  const navigate = useNavigate()
  if (session.status !== 'active') return null
  const remove = (i: Item) => confirmDelete(i.name, run, () => setActive(db, session.identity.uid, i, false), () => setActive(db, session.identity.uid, i, true))

  const categoryName = (id: string) => categories.find((c) => c.id === id)?.label[language] ?? ''
  const owner = (item: Item) => (item.unitIds.length ? unitNames(units, item.unitIds) : t('invGroupStock'))
  const watch = items.filter((i) => needsAttention(i, today())).length
  const shown = items.filter(
    (i) =>
      (!category || i.categoryId === category) &&
      (!kind || i.kind === kind) &&
      (filter === 'archived' ? !i.active : filter === 'attention' ? needsAttention(i, today()) : i.active) &&
      fold(`${i.name} ${i.code} ${i.location} ${owner(i)}`).includes(fold(search)),
  )

  const exportList = () =>
    downloadCsv(`${filename}-${today()}.csv`, [
      [t('invName'), t('invCategory'), t('invOwner'), t('invMeasure'), t('invAvailable'), t('invTotal'), t('invDamaged'), t('invMinStock'), t('invLocation'), t('invExpiry')],
      ...shown.map((i) => [i.name, categoryName(i.categoryId), owner(i), t(MEASURE_KEYS[i.measure]), ...[i.available, i.total, i.damaged, i.minStock].map((n) => n.toLocaleString(dateLocale(language))), i.location, i.expiryDate ?? '']),
    ])

  return (
    <section className={card}>
      <label>
        {t('invSearch')}
        <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      {(watch > 0 || filter !== 'active') && (
        <button type="button" className={`${buttonSecondary} mt-3`} onClick={() => setFilter(filter === 'active' ? 'attention' : 'active')}>
          {filter === 'active' ? fill(t('invToWatch'), { count: String(watch) }) : t('invShowAll')}
        </button>
      )}
      <details className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary">{t('invFilters')}</summary>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>
            {t('invCategory')}
            <select className={field} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">{t('invAll')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label[language]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('invKind')}
            <select className={field} value={kind} onChange={(e) => setKind(e.target.value as Kind | '')}>
              <option value="">{t('invAll')}</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(KIND_KEYS[k])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('invShow')}
            <select className={field} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
              <option value="active">{t('invInUse')}</option>
              <option value="attention">{t('invAttention')}</option>
              <option value="archived">{t('invArchived')}</option>
            </select>
          </label>
        </div>
        <button type="button" className={`${buttonSecondary} mt-3`} disabled={shown.length === 0} onClick={exportList}>
          {t('invExport')}
        </button>
      </details>
      {shown.length === 0 ? (
        <p className="mt-4">{t('invNone')}</p>
      ) : (
        <Sections list={split ? split(shown) : [{ key: 'all', title: '', tone: 'none', items: shown }]}>
          {(list) => (
        <ul className="mt-2">
          {list.map((i) => (
            <SwipeRow
              key={i.id}
              name={i.name}
              rowClassName="border-t border-line"
              className="bg-white py-2"
              disabled={busy}
              onEdit={i.active && manages(session, i) ? () => navigate(`/inventory/${i.id}`, { state: { edit: true } }) : undefined}
              onRemove={i.active && manages(session, i) && onLoan(i) === 0 ? () => remove(i) : undefined}
            >
              <Link to={`/inventory/${i.id}`} className="flex min-h-11 items-center gap-3 hover:bg-canvas">
                {features.inventoryPhotos && <Thumb itemId={i.id} />}
                <span className="min-w-0 flex-1">
                  <strong className="text-base text-primary">
                    {i.name}
                    {i.code && ` · ${i.code}`}
                  </strong>
                  <span className="block text-muted">
                    {[i.unitIds.length ? owner(i) : categoryName(i.categoryId), i.location].filter(Boolean).join(' · ')}
                  </span>
                  {loans
                    .filter((l) => l.itemId === i.id && isOut(l) && outstanding(l) > 0)
                    .map((l) => (
                      <span key={l.id} className="block text-muted">
                        {fill(t('invBorrowedBy'), { who: unitNames(units, [l.borrowerUnitId]), quantity: quantity(outstanding(l), i.measure) })}
                      </span>
                    ))}
                  {i.condition !== 'needsReplacement' && <span className="mr-1 text-xs text-muted">{t(ITEM_CONDITION_KEYS[i.condition])}</span>}
                  <Chips item={i} />
                </span>
                <span className="shrink-0 text-right">
                  <strong className="text-lg">{quantity(i.available, i.measure)}</strong>
                  <span className="block text-xs text-muted">{fill(t('invOutOf'), { quantity: i.total.toLocaleString(dateLocale(language)) })}</span>
                </span>
              </Link>
              {i.active && manages(session, i) && (
                <>
                  <div className="mt-1 flex items-center justify-end gap-1">
                    <span className="pointer-coarse:hidden flex">
                      <button type="button" className={iconButton} aria-label={`${t('edit')} : ${i.name}`} onClick={() => navigate(`/inventory/${i.id}`, { state: { edit: true } })}>
                        <Icon name="edit" className="size-4" />
                      </button>
                      {onLoan(i) === 0 && (
                        <button type="button" className={iconButton} aria-label={`${t('actRemove')} : ${i.name}`} disabled={busy} onClick={() => remove(i)}>
                          <Icon name="trash" className="size-4" />
                        </button>
                      )}
                    </span>
                    <button
                      type="button"
                      aria-expanded={updating === i.id}
                      aria-label={`${t(updating === i.id ? 'invClose' : 'invUpdate')} : ${i.name}`}
                      className={buttonSecondary}
                      onClick={() => setUpdating(updating === i.id ? '' : i.id)}
                    >
                      {t(updating === i.id ? 'invClose' : 'invUpdate')}
                    </button>
                  </div>
                  {updating === i.id && (
                    <div className="mt-3 rounded-xl bg-canvas p-3">
                      <QuickLog
                        item={i}
                        busy={busy}
                        onLog={(type, q, note, expiry) => run(() => once([i.id, type, q, note, expiry], (op) => logStock(db, session.identity.uid, i.id, type, q, note, expiry, op)))}
                      />
                    </div>
                  )}
                </>
              )}
            </SwipeRow>
          ))}
        </ul>
          )}
        </Sections>
      )}
    </section>
  )
}

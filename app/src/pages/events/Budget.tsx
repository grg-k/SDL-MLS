import { useState } from 'react'
import { isDriveUrl } from '../../activities/model'
import { foodCost, totals, type BudgetLine } from '../../activities/plan'
import { useCatalog } from '../../activities/useKinds'
import type { Activity } from '../../data/activities'
import { removeRecord, saveRecord } from '../../data/children'
import { CURRENCIES, feesPath, fromMinor, toMinor, type Currency, type Fees } from '../../data/registrations'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill } from '../inventory/format'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { downloadCsv } from '../members/download'
import { card } from '../Page'
import { RecordForm, useMoney } from './fields'
import { useRegistrationRecords } from './Participants'
import { leadsActivity, type Active } from './shared'
import { useList } from './useRecords'
import { Failure, Loading } from '../../layout/States'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'

interface Draft {
  id?: string
  kind: BudgetLine['kind']
  categoryId: string
  description: string
  currency: Currency
  estimated: string
  actual: string
  responsible: string
  docUrl: string
}
const EMPTY: Draft = { kind: 'expense', categoryId: '', description: '', currency: 'USD', estimated: '', actual: '', responsible: '', docUrl: '' }
const toDraft = (l: BudgetLine): Draft => ({
  ...l,
  estimated: String(fromMinor(l.estimated, l.currency)),
  actual: l.actual === null ? '' : String(fromMinor(l.actual, l.currency)),
})

export function useBudget(session: Active, activity: Activity) {
  const lines = useList(activity.id, 'budget')
  const meals = useList(activity.id, 'meals')
  const fees = Object.values(useRegistrationRecords<Fees>(session, feesPath(activity.id), true))
  const figures = (currency: Currency) => totals(lines.list ?? [], fees, foodCost(meals.list ?? [], activity.count, currency), currency)
  return { lines, figures }
}

export function Figures({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const money = useMoney()
  const { figures } = useBudget(session, activity)
  const ROWS: [MessageKey, keyof ReturnType<typeof figures>][] = [
    ['budEstExpense', 'estimatedExpense'],
    ['budActExpense', 'actualExpense'],
    ['budExpIncome', 'expectedIncome'],
    ['budColIncome', 'collectedIncome'],
    ['budOutstanding', 'outstanding'],
    ['budPlanned', 'plannedBalance'],
    ['budBalance', 'balance'],
  ]
  return (
    <section className={`${card} overflow-x-auto`}>
      <table className="w-full text-right tabular-nums">
        <thead>
          <tr className="text-muted">
            <th className="text-left font-semibold">{t('budSummary')}</th>
            {CURRENCIES.map((c) => (
              <th key={c} className="pl-4 font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([label, key]) => (
            <tr key={key} className="border-t border-line">
              <th className="py-2 text-left font-normal">{t(label)}</th>
              {CURRENCIES.map((c) => {
                const value = figures(c)[key] as number
                return (
                  <td key={c} className={`pl-4 ${value < 0 ? 'font-bold text-negative' : ''}`}>
                    {money(value, c)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** Expenses and other income. Fees come from the registrations and food from the menu. */
export function Budget({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const money = useMoney()
  const categories = useCatalog('expenseCategories')
  const { lines, figures } = useBudget(session, activity)
  const [editing, setEditing] = useState<Draft | null>(null)
  const [badLink, setBadLink] = useState(false)
  const { busy, error, run } = useAction()
  // The Chef de Groupe reads a unit's budget without changing it.
  const edits = leadsActivity(session, activity)
  const set = (part: Partial<Draft>) => setEditing((d) => d && { ...d, ...part })

  if (lines.failed) return <Failure />
  if (!lines.list) return <Loading />

  const save = async (d: Draft) => {
    const docUrl = d.docUrl.trim()
    setBadLink(!!docUrl && !isDriveUrl(docUrl))
    if (docUrl && !isDriveUrl(docUrl)) return
    const line = {
      id: d.id, kind: d.kind, categoryId: d.kind === 'expense' ? d.categoryId : '', description: d.description.trim(), currency: d.currency,
      estimated: toMinor(Number(d.estimated || 0), d.currency), actual: d.actual === '' ? null : toMinor(Number(d.actual), d.currency),
      responsible: d.responsible.trim(), docUrl,
    }
    if (await run(() => saveRecord(session.identity.uid, activity.id, 'budget', line))) setEditing(null)
  }
  const exportLines = () =>
    downloadCsv(`${activity.title} - ${t('wsBudget')}.csv`, [
      [t('budKind'), t('plnCategory'), t('docNote'), t('actCurrency'), t('budEstimated'), t('budActual'), t('wsLeads')],
      ...lines.list!.map((l) => [
        t(l.kind === 'expense' ? 'budExpense' : 'budIncome'), categories.label(l.categoryId), l.description, l.currency,
        String(fromMinor(l.estimated, l.currency)), l.actual === null ? '' : String(fromMinor(l.actual, l.currency)), l.responsible,
      ]),
    ])
  const step = editing?.currency === 'LBP' ? '1' : '0.01'

  return (
    <>
      <Figures session={session} activity={activity} />
      {editing ? (
        <RecordForm busy={busy} error={error} problem={badLink ? 'wsBadLink' : null} onSubmit={() => void save(editing)} onCancel={() => setEditing(null)}>
          <label>
            {t('budKind')}
            <select className={field} value={editing.kind} onChange={(e) => set({ kind: e.target.value as Draft['kind'] })}>
              <option value="expense">{t('budExpense')}</option>
              <option value="income">{t('budIncome')}</option>
            </select>
          </label>
          {editing.kind === 'expense' && (
            <label>
              {t('plnCategory')}
              <select className={field} value={editing.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
                <option value="">—</option>
                {categories.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t('docNote')}
            <input required maxLength={120} className={field} value={editing.description} onChange={(e) => set({ description: e.target.value })} />
          </label>
          <label>
            {t('actCurrency')}
            <select className={field} value={editing.currency} onChange={(e) => set({ currency: e.target.value as Currency })}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            {t('budEstimated')}
            <input required type="number" min={0} step={step} className={field} value={editing.estimated} onChange={(e) => set({ estimated: e.target.value })} />
          </label>
          <label>
            {t('budActual')} ({t('invOptional')})
            <input type="number" min={0} step={step} className={field} value={editing.actual} onChange={(e) => set({ actual: e.target.value })} />
          </label>
          <label>
            {t('wsLeads')}
            <input maxLength={80} className={field} value={editing.responsible} onChange={(e) => set({ responsible: e.target.value })} />
          </label>
          <label>
            {t('docLink')} ({t('invOptional')})
            <input type="url" maxLength={500} className={field} value={editing.docUrl} onChange={(e) => set({ docUrl: e.target.value })} />
          </label>
        </RecordForm>
      ) : (
        <div className="mb-4 flex flex-wrap gap-2 text-sm">
          {edits && (
            <button type="button" className={buttonPrimary} onClick={() => setEditing(EMPTY)}>
              {t('budAdd')}
            </button>
          )}
          {lines.list.length > 0 && (
            <button type="button" className={buttonSecondary} onClick={exportLines}>
              {t('actExport')}
            </button>
          )}
        </div>
      )}
      <Refusal error={editing ? null : error} />
      {(['expense', 'income'] as const).map((kind) => {
        const mine = lines.list!.filter((l) => l.kind === kind)
        const food = kind === 'expense' ? CURRENCIES.filter((c) => figures(c).food > 0) : []
        const due = kind === 'income' ? CURRENCIES.filter((c) => figures(c).fees.due > 0 || figures(c).fees.paid > 0) : []
        return (
          <section key={kind} className={card}>
            <h2 className="mb-1 text-base font-bold">{t(kind === 'expense' ? 'budExpenses' : 'budIncomes')}</h2>
            {mine.length + food.length + due.length === 0 && <p className="text-muted">{t('budNone')}</p>}
            <ul>
              {food.map((c) => (
                <li key={c} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
                  <span>
                    <strong>{t('budFood')}</strong>
                    <span className="block text-muted">{t('budFromMenu')}</span>
                  </span>
                  <span>{money(figures(c).food, c)}</span>
                </li>
              ))}
              {due.map((c) => (
                <li key={c} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
                  <span>
                    <strong>{t('budFees')}</strong>
                    <span className="block text-muted">{t('budFromRegistrations')}</span>
                  </span>
                  <span>{fill(t('actTotals'), { currency: c, paid: money(figures(c).fees.paid, c), due: money(figures(c).fees.due, c) })}</span>
                </li>
              ))}
              {mine.map((l) => (
                <SwipeRow key={l.id} name={l.description} disabled={busy} onEdit={edits ? () => setEditing(toDraft(l)) : undefined} onRemove={edits ? () => confirmDelete(l.description, run, () => removeRecord(activity.id, 'budget', l.id), () => saveRecord(session.identity.uid, activity.id, 'budget', l)) : undefined} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="mr-auto">
                    <strong>{l.description}</strong>
                    <span className="block text-muted">{[categories.label(l.categoryId), l.responsible].filter(Boolean).join(' · ')}</span>
                    {isDriveUrl(l.docUrl) && (
                      <a href={l.docUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
                        {t('wsOpenDrive')}
                      </a>
                    )}
                  </span>
                  <span className="text-right tabular-nums">
                    {t('budEstimated')} {money(l.estimated, l.currency)}
                    <span className="block font-bold">{l.actual === null ? t('budNotYet') : `${t('budActual')} ${money(l.actual, l.currency)}`}</span>
                  </span>
                  {edits && (
                    <>
                    <button type="button" className={`pointer-coarse:hidden ${buttonSecondary}`} onClick={() => setEditing(toDraft(l))}>
                      {t('edit')}
                    </button>
                    <button
                      type="button"
                      className="pointer-coarse:hidden btn-danger"
                      disabled={busy}
                      onClick={() => confirmDelete(l.description, run, () => removeRecord(activity.id, 'budget', l.id), () => saveRecord(session.identity.uid, activity.id, 'budget', l))}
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
    </>
  )
}

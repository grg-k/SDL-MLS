import type { ReactNode } from 'react'
import { addDays, dayCount } from '../../activities/plan'
import type { Activity } from '../../data/activities'
import { fromMinor, type Currency } from '../../data/registrations'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { Refusal } from '../inventory/LoanPanel'
import { card } from '../Page'

export function useMoney() {
  const { language } = useI18n()
  return (minor: number, currency: Currency) => `${fromMinor(minor, currency).toLocaleString(dateLocale(language), { maximumFractionDigits: 2 })} ${currency}`
}

/** The days of an activity, as choices: "Day 2 · Tue 6 July". */
export function useDays(activity: Activity) {
  const { language, t } = useI18n()
  return Array.from({ length: Math.min(61, Math.max(1, dayCount(activity.fromDate, activity.toDate))) }, (_, i) => ({
    day: i,
    label: `${t('prgDay')} ${i + 1} · ${new Date(`${addDays(activity.fromDate, i)}T12:00:00`).toLocaleDateString(dateLocale(language), { weekday: 'long', day: 'numeric', month: 'long' })}`,
  }))
}

/** The frame every add or edit form of a section shares. */
export function RecordForm({ children, busy, error, problem, onSubmit, onCancel }: {
  children: ReactNode
  busy: boolean
  error: MessageKey | null
  problem?: MessageKey | null
  onSubmit: () => void
  onCancel: () => void
}) {
  const { t } = useI18n()
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
      className={`${card} grid gap-3 sm:grid-cols-2`}
    >
      {children}
      <Refusal error={error} />
      <p role="alert" className="font-semibold text-negative empty:hidden sm:col-span-2">
        {problem && t(problem)}
      </p>
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy}>
          {t('save')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

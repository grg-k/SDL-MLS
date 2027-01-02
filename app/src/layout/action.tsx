import { useState } from 'react'
import { StockError } from '../data/inventoryOps'
import type { MessageKey } from '../i18n/fr'
import { dateLocale, useI18n } from '../i18n/i18n'
import { toast } from './toast'

/** Runs an action, confirms it, and says plainly why it was refused. */
export function useAction(reload?: () => Promise<void>) {
  const [error, setError] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      toast()
      return true
    } catch (e) {
      setError(e instanceof StockError ? 'invStockError' : 'genericError')
      return false
    } finally {
      await reload?.()
      setBusy(false)
    }
  }
  return { error, busy, run }
}

export function Refusal({ error }: { error: MessageKey | null }) {
  const { t } = useI18n()
  return (
    <p role="alert" className="mb-3 font-semibold text-negative empty:hidden">
      {error && t(error)}
    </p>
  )
}

/** A day (yyyy-mm-dd) or a moment, written the reader's way. */
export function useDay() {
  const { language } = useI18n()
  return (value: string | number) => new Date(typeof value === 'string' ? `${value}T12:00:00` : value).toLocaleDateString(dateLocale(language))
}

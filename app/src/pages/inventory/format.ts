import { dateLocale, useI18n } from '../../i18n/i18n'
import { isWhole, MAX_QUANTITY, type Measure } from '../../inventory/model'
import { MEASURE_KEYS } from './labels'

/** "3 kg", "12 pièces": a quantity is never shown without what it is counted in. */
export function useQuantity() {
  const { language, t } = useI18n()
  return (value: number, measure: Measure) => `${value.toLocaleString(dateLocale(language))} ${t(MEASURE_KEYS[measure])}`
}

/** Puts names and figures into a sentence such as "{unit} borrowed {quantity}". */
export const fill = (sentence: string, values: Record<string, string>) =>
  sentence.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all)

/** Limits for a number field: whole numbers for things that cannot be split. */
export const quantityField = (measure: Measure, min?: 0) => ({
  type: 'number',
  required: true,
  inputMode: 'decimal' as const,
  step: isWhole(measure) ? 1 : 0.001,
  min: min ?? (isWhole(measure) ? 1 : 0.001),
  max: MAX_QUANTITY,
})

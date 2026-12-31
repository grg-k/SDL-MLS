import { today } from '../../attendance/model'
import { useI18n } from '../../i18n/i18n'
import { expiry, isLow, onLoan, type Item } from '../../inventory/model'
import { useQuantity } from './format'
import { chip, EXPIRY_KEYS } from './labels'

/** Everything worth noticing about an item, always as words, never colour alone. */
export function Chips({ item }: { item: Item }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const date = expiry(item, today())
  const out = onLoan(item)
  return (
    <span className="flex flex-wrap gap-1">
      {!item.active && <span className={`${chip} bg-canvas`}>{t('invArchived')}</span>}
      {out > 0 && <span className={`${chip} bg-primary text-white`}>{t('invOnLoan')} : {quantity(out, item.measure)}</span>}
      {item.condition === 'needsReplacement' && <span className={`${chip} border border-negative bg-white text-negative`}>{t('invReplace')}</span>}
      {isLow(item) && <span className={`${chip} bg-accent/25`}>{t('invLow')}</span>}
      {item.damaged > 0 && (
        <span className={`${chip} border border-negative bg-white text-negative`}>
          {t('invDamaged')} : {quantity(item.damaged, item.measure)}
        </span>
      )}
      {date && <span className={`${chip} border border-negative bg-white text-negative`}>{t(EXPIRY_KEYS[date])}</span>}
    </span>
  )
}

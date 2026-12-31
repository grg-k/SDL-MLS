import { useI18n } from '../../i18n/i18n'
import type { Sex } from '../../members/branches'

/** Blue or pink. The two symbols also differ in shape, and carry a label for screen readers. */
export function SexIcon({ sex }: { sex: Sex }) {
  const { t } = useI18n()
  const label = t(sex === 'M' ? 'unitBoys' : 'unitGirls')
  return (
    <span role="img" aria-label={label} title={label} className={`text-lg font-bold leading-none ${sex === 'M' ? 'text-blue-600' : 'text-pink-600'}`}>
      {sex === 'M' ? '♂' : '♀'}
    </span>
  )
}

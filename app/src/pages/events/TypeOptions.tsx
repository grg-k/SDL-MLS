import type { ActivityType } from '../../activities/model'
import { useCategories } from '../../activities/useKinds'
import { useI18n } from '../../i18n/i18n'

/** The options of a type chooser, grouped by category. */
export function TypeOptions({ types, current }: { types: ActivityType[]; current?: string }) {
  const { language } = useI18n()
  const categories = useCategories()
  return categories.map((c) => {
    const list = types.filter((x) => x.category === c.id && (x.active || x.id === current))
    if (list.length === 0) return null
    return (
      <optgroup key={c.id} label={c.label}>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.label[language]}
          </option>
        ))}
      </optgroup>
    )
  })
}

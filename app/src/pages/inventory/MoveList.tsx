import { Link } from 'react-router-dom'
import { dateLocale, useI18n } from '../../i18n/i18n'
import type { Measure, Move, Snapshot } from '../../inventory/model'
import type { Unit } from '../../members/model'
import { fill, useQuantity } from './format'
import { ITEM_CONDITION_KEYS, MOVE_KEYS, unitNames } from './labels'

/** What changed in a rename, transfer, move or archive, one "before → after" each. */
function useChanges(units: Unit[]) {
  const { t } = useI18n()
  const owner = (ids: string[]) => (ids.length ? unitNames(units, ids) : t('invGroupStock'))
  return ({ before, after }: { before: Snapshot; after: Snapshot }) => {
    const lines: string[] = []
    const line = (label: string, from: string, to: string) => from !== to && lines.push(`${label} : ${from || '—'} → ${to || '—'}`)
    line(t('invName'), before.name, after.name)
    line(t('invOwner'), owner(before.unitIds), owner(after.unitIds))
    line(t('invLocation'), before.location, after.location)
    line(t('invCondition'), t(ITEM_CONDITION_KEYS[before.condition]), t(ITEM_CONDITION_KEYS[after.condition]))
    if (before.active !== after.active) lines.push(t(after.active ? 'invRestored' : 'invArchived'))
    return lines.join(' · ')
  }
}

export function MoveList({ moves, units, measureOf, showItem = false }: {
  moves: Move[]
  units: Unit[]
  measureOf: (move: Move) => Measure
  /** On the history across items, each line says which item it is about. */
  showItem?: boolean
}) {
  const { language, t } = useI18n()
  const quantity = useQuantity()
  const changes = useChanges(units)
  return (
    <ul>
      {moves.map((m) => (
        <li key={`${m.itemId}/${m.id}`} className="border-t border-line py-2">
          {showItem && (
            <Link to={`/inventory/${m.itemId}`} className="flex min-h-11 items-center font-semibold text-primary">
              {m.itemName}
            </Link>
          )}
          <p>
            <strong>{t(MOVE_KEYS[m.type])}</strong>
            {m.type !== 'details' && ` : ${quantity(m.quantity, measureOf(m))}`}
            {m.type === 'return' && m.deltaDamaged > 0 && ` (${t('invDamaged')} : ${quantity(m.deltaDamaged, measureOf(m))})`}
            {m.unitId && ` · ${unitNames(units, [m.unitId])}`}
            {m.note && ` · ${m.note}`}
          </p>
          {m.changes && <p>{changes(m.changes)}</p>}
          <p className="text-muted">
            {new Date(m.date).toLocaleString(dateLocale(language), { dateStyle: 'short', timeStyle: 'short' })} · {m.actorName}
            {m.type !== 'details' &&
              ` · ${fill(t('invThen'), { available: quantity(m.availableAfter, measureOf(m)), total: m.totalAfter.toLocaleString(dateLocale(language)) })}`}
          </p>
        </li>
      ))}
    </ul>
  )
}

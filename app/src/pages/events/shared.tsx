import { LEADER_SECTIONS, PATROL_TYPES, SECTIONS, STATUS_KEYS, type Status } from '../../activities/model'
import { isCp, isManager, ledUnits, leadsUnits, type Session } from '../../auth/model'
import type { Activity } from '../../data/activities'
import { useI18n } from '../../i18n/i18n'
import { fill } from '../inventory/format'
import { chip } from '../inventory/labels'

export type Active = Extract<Session, { status: 'active' }>

/** Display only: firestore.rules enforce the same limits. A group-wide activity is the Chef de Groupe's. */
export const leadsActivity = (session: Active, a: Pick<Activity, 'unitId'>) =>
  a.unitId === null ? isManager(session) : ledUnits(session).includes(a.unitId)
/** A CP also prepares their own patrouille's camps and days. */
export const preparesActivity = (session: Active, a: Pick<Activity, 'unitId' | 'subUnitId' | 'typeId'>) =>
  leadsActivity(session, a) || (isCp(session) && a.subUnitId !== null && session.access!.subUnitIds.includes(a.subUnitId) && PATROL_TYPES.includes(a.typeId))
/** Budget, fees and registrations: the unit's chiefs, and the Chef de Groupe to look. */
export const seesMoney = (session: Active, a: Pick<Activity, 'unitId'>) => isManager(session) || leadsActivity(session, a)

/** The tabs this person gets: switched-on sections, without money for those who may not read it. */
export const visibleSections = (session: Active, a: Pick<Activity, 'unitId' | 'sections'>, inventory: boolean) =>
  SECTIONS.filter(
    (s) =>
      a.sections.includes(s) &&
      (s !== 'materials' || inventory) &&
      (!LEADER_SECTIONS.includes(s) || seesMoney(session, a) || (s !== 'budget' && leadsUnits(session) && a.unitId === null)),
  )

export function StatusChip({ status }: { status: Status }) {
  const { t } = useI18n()
  const color = status === 'cancelled' ? 'border border-negative bg-white text-negative' : status === 'scheduled' || status === 'ongoing' ? 'border border-positive bg-white text-positive' : status === 'completed' ? 'bg-canvas' : 'bg-accent/25'
  return <span className={`${chip} ${color}`}>{t(STATUS_KEYS[status])}</span>
}

export function ProgressBar({ done, total }: { done: number; total: number }) {
  const { t } = useI18n()
  if (!total) return null
  return (
    <span className="flex items-center gap-2 text-xs text-muted">
      <span className="h-2 w-24 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="block h-full bg-positive" style={{ width: `${(100 * done) / total}%` }} />
      </span>
      {fill(t('wsProgress'), { done: String(done), total: String(total) })}
    </span>
  )
}

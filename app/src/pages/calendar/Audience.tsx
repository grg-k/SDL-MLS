import { ROLES } from '../../auth/model'
import type { Audience } from '../../calendar/model'
import { useI18n } from '../../i18n/i18n'
import type { Unit } from '../../members/model'

/**
 * The Chef de Groupe's choice: everyone, or some units, or some roles. With `leadersOnly` it only ever
 * reaches a unit's chiefs and assistants, so it says so and offers no roles.
 */
export function AudiencePicker({ value, units, leadersOnly, onChange }: { value: Audience; units: Unit[]; leadersOnly?: boolean; onChange: (value: Audience) => void }) {
  const { t } = useI18n()
  const box = (label: string, checked: boolean, change: (on: boolean) => void) => (
    <label key={label} className="flex min-h-11 items-center gap-2">
      <input type="checkbox" className="size-5" checked={checked} onChange={(e) => change(e.target.checked)} />
      {label}
    </label>
  )
  const toggle = <T,>(list: T[], item: T, on: boolean) => (on ? [...list, item] : list.filter((x) => x !== item))
  return (
    <fieldset className="flex flex-wrap gap-x-5 sm:col-span-2">
      <legend className="font-semibold">{t(leadersOnly ? 'annToLeaders' : 'calAudience')}</legend>
      {box(t(leadersOnly ? 'annAllLeaders' : 'wholeGroup'), value.everyone, (everyone) => onChange({ everyone, unitIds: [], roles: [] }))}
      {!value.everyone && units.map((u) => box(u.name, value.unitIds.includes(u.id), (on) => onChange({ ...value, unitIds: toggle(value.unitIds, u.id, on).slice(0, 10), roles: leadersOnly ? [] : value.roles })))}
      {!value.everyone && !leadersOnly && ROLES.filter((r) => r !== 'groupLeader').map((r) => box(t(r), value.roles.includes(r), (on) => onChange({ ...value, roles: toggle(value.roles, r, on) })))}
    </fieldset>
  )
}

export const nobody = (a: Audience) => !a.everyone && a.unitIds.length === 0 && a.roles.length === 0

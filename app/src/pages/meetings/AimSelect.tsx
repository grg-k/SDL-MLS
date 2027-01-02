import { useId } from 'react'
import { useI18n } from '../../i18n/i18n'
import { Icon } from '../../layout/Icon'

/** The five buts of scouting. Their names are the group's own, so they stay in French. */
const AIMS = ['Social', 'Personnalité', 'Spirituel', 'Physique', 'Manuel']

/** A réunion's but, picked from a dropdown. One can serve several, kept as "Spirituel + Manuel". */
export function AimSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useI18n()
  const label = useId()
  const chosen = value ? value.split('+').map((x) => x.trim()).filter(Boolean) : []
  // Anything written by hand before stays listed, so that it can be unticked.
  const options = [...AIMS, ...chosen.filter((x) => !AIMS.includes(x))]
  const toggle = (aim: string) => onChange(options.filter((x) => (x === aim ? !chosen.includes(x) : chosen.includes(x))).join(' + '))

  return (
    <div className="min-w-0 basis-56">
      <span id={label}>{t('meetAim')}</span>
      <details
        className="group relative"
        // Closes on leaving it, as a list of choices does.
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.open = false
        }}
      >
        <summary aria-describedby={label} className="field flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <span className={`truncate ${chosen.length ? '' : 'text-muted'}`}>{chosen.join(' + ') || t('meetAimPick')}</span>
          <Icon name="right" className="size-4 shrink-0 rotate-90 group-open:-rotate-90" />
        </summary>
        <ul tabIndex={-1} className="absolute inset-x-0 z-20 mt-1 rounded-lg border-2 border-line bg-white p-1 shadow-lift">
          {options.map((aim) => (
            <li key={aim}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 hover:bg-primary-soft">
                <input type="checkbox" className="size-5" checked={chosen.includes(aim)} onChange={() => toggle(aim)} />
                {aim}
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}

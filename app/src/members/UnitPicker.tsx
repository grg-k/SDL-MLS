import { Link, useSearchParams } from 'react-router-dom'
import { useI18n } from '../i18n/i18n'
import { Icon } from '../layout/Icon'
import type { Unit } from './model'
import { Sections } from './SectionList'
import { sections } from './sections'

/** The Unités under their branche. Opening one puts it in the address, so that "back" returns here. */
export function UnitPicker({ units, detail }: { units: Unit[]; detail: (unit: Unit) => string }) {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const open = (id: string) => {
    const next = new URLSearchParams(params)
    next.set('unit', id)
    return { search: next.toString() }
  }
  return (
    <Sections list={sections('branch', units, (u) => ({ unitId: u.id }), { units, subUnits: [] }, { wholeUnit: t('attWholeUnit'), shared: t('secShared') })}>
      {(list) => (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((u) => (
            <li key={u.id}>
              <Link to={open(u.id)} className="branch-card flex min-h-16 items-center justify-between gap-3 rounded-xl border border-line bg-white px-4 py-3 hover:border-primary">
                <span>
                  <strong className="block text-base text-primary">{u.name}</strong>
                  <span className="text-muted">{detail(u)}</span>
                </span>
                <Icon name="right" className="size-5 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sections>
  )
}

/** The way back from one Unité to the list of them. */
export function AllUnits() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  return (
    <button
      type="button"
      className="text-link"
      onClick={() => {
        const next = new URLSearchParams(params)
        next.delete('unit')
        setParams(next)
      }}
    >
      ← {t('mbrAllUnits')}
    </button>
  )
}

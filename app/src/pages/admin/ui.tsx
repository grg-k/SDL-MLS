import type { ReactNode } from 'react'
import { useI18n } from '../../i18n/i18n'
import { buttonSecondary, field } from '../AuthScreen'

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-4 rounded-2xl border border-line bg-white p-5 text-sm">
      <h2 className="mb-3 text-base font-bold">{title}</h2>
      {children}
    </section>
  )
}

export function Text(props: { label: string; value: string; onChange: (value: string) => void; maxLength?: number; lang?: string }) {
  return (
    <label className="block min-w-0 flex-1 basis-48">
      {props.label}
      <input className={field} lang={props.lang} value={props.value} maxLength={props.maxLength ?? 80} onChange={(e) => props.onChange(e.target.value)} />
    </label>
  )
}

export function Select<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <label className="block min-w-0 flex-1 basis-48">
      {props.label}
      <select className={field} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" className="size-5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}

/** Reordering with buttons works with a keyboard and on a phone, unlike dragging. */
export function Reorder<T extends string>({ items, name, onChange, children }: {
  items: T[]
  name: (item: T) => string
  onChange: (items: T[]) => void
  children: (item: T) => ReactNode
}) {
  const { t } = useI18n()
  const move = (from: number, to: number) => {
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  return (
    <ol>
      {items.map((item, i) => (
        <li key={item} className="flex items-start gap-3 border-t border-line py-3 first:border-t-0">
          <div className="flex flex-col gap-1">
            {([['cfgMoveUp', '↑', i - 1], ['cfgMoveDown', '↓', i + 1]] as const).map(([key, arrow, to]) => (
              <button
                key={key}
                type="button"
                className={`${buttonSecondary} size-11 !px-0`}
                aria-label={`${t(key)} : ${name(item)}`}
                disabled={to < 0 || to >= items.length}
                onClick={() => move(i, to)}
              >
                {arrow}
              </button>
            ))}
          </div>
          <div className="min-w-0 flex-1">{children(item)}</div>
        </li>
      ))}
    </ol>
  )
}

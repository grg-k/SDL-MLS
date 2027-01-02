import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { useI18n } from '../../i18n/i18n'
import type { MessageKey } from '../../i18n/fr'
import { Icon } from '../../layout/Icon'
import { SwipeRow } from '../../layout/SwipeRow'
import { useDragRows } from '../../layout/useDragRows'
import { buttonSecondary, field } from '../AuthScreen'

export interface Column<T> {
  key: keyof T & string
  label: MessageKey
  type?: 'time'
  long?: boolean
  /** Draws its own field instead of an input. */
  render?: (value: string, set: (value: string) => void, row: number) => ReactNode
}

/**
 * A list edited line by line: the programme, the games. A line is dragged to another place, and
 * removed by sliding it left (touch) or with its bin (mouse). Enter starts the next line.
 */
export function Rows<T>({ rows, columns, max, add, keep, onChange }: {
  rows: T[]
  columns: Column<T>[]
  max: number
  add: MessageKey
  /** A column that stays in its place when lines are reordered, as the times of a programme do. */
  keep?: keyof T & string
  onChange: (rows: T[]) => void
}) {
  const { t } = useI18n()
  const [added, setAdded] = useState(-1)
  const drag = useDragRows((from, to) => {
    const order = [...rows]
    order.splice(to, 0, ...order.splice(from, 1))
    onChange(keep ? order.map((r, i) => ({ ...r, [keep]: rows[i]![keep] })) : order)
  })
  // Short columns share one line under common headings; long ones need a block each.
  const compact = columns.every((c) => !c.long)
  const template = { gridTemplateColumns: columns.map((c) => (c.type === 'time' ? '7.25rem' : 'minmax(0,1fr)')).join(' ') }
  const next = () => {
    if (rows.length >= max) return
    setAdded(rows.length)
    onChange([...rows, Object.fromEntries(columns.map((c) => [c.key, ''])) as T])
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    // Never saves the whole form by surprise.
    e.preventDefault()
    next()
  }
  return (
    <>
      {compact && rows.length > 0 && (
        <div className="grid gap-2 border-b-2 border-primary pr-1 pb-1 pl-9 font-bold text-muted pointer-fine:pr-12" style={template} aria-hidden="true">
          {columns.map((c) => (
            <span key={c.key}>{t(c.label)}</span>
          ))}
        </div>
      )}
      <ul>
        {rows.map((row, i) => {
          const name = (row[columns.find((c) => c.key !== keep)!.key] as string) || `${i + 1}`
          const remove = () => onChange(rows.filter((_, n) => n !== i))
          return (
            <SwipeRow key={i} name={name} onRemove={remove} className="flex items-start bg-white py-1.5" {...drag.row(i)}>
              <button {...drag.handle(i)} className={`${drag.handle(i).className} mt-1`} aria-label={t('meetDrag').replace('{title}', () => name)}>
                <Icon name="grip" className="size-4" />
              </button>
              <div className={`min-w-0 flex-1 px-0.5 ${compact ? 'grid gap-2' : 'flex flex-wrap items-end gap-2'}`} style={compact ? template : undefined}>
                {columns.map((c, n) => {
                  const props = {
                    className: `${field} ${compact ? '!mt-0 min-w-0 !px-2 [&::-webkit-calendar-picker-indicator]:hidden' : ''}`,
                    value: row[c.key] as string,
                    onChange: (e: { target: { value: string } }) => onChange(rows.map((r, k) => (k === i ? { ...r, [c.key]: e.target.value } : r))),
                  }
                  const input = c.long ? <textarea rows={5} maxLength={3000} placeholder={t('fileListHint')} {...props} /> : <input type={c.type} maxLength={120} autoFocus={i === added && n === 0} onKeyDown={enter} {...props} />
                  if (c.render) return <div key={c.key} className="basis-full">{c.render(props.value, (value) => props.onChange({ target: { value } }), i)}</div>
                  return (
                    <label key={c.key} className={compact ? 'min-w-0' : c.long ? 'basis-full' : 'min-w-0 flex-1 basis-36'}>
                      <span className={compact ? 'sr-only' : ''}>{t(c.label)}</span>
                      {input}
                    </label>
                  )
                })}
              </div>
              <button type="button" className="pointer-coarse:hidden mt-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-negative-soft hover:text-negative" aria-label={`${t('actRemove')} : ${name}`} onClick={remove}>
                <Icon name="trash" className="size-4" />
              </button>
            </SwipeRow>
          )
        })}
      </ul>
      {rows.length < max && (
        <button type="button" className={`${buttonSecondary} mt-2`} onClick={next}>
          <Icon name="plus" />
          {t(add)}
        </button>
      )}
    </>
  )
}

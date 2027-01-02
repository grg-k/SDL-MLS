import { useState } from 'react'
import { useI18n } from '../../i18n/i18n'
import { Icon } from '../../layout/Icon'
import { buttonSecondary } from '../AuthScreen'
import { MaterialPicker, type NewLine } from '../events/Materials'
import type { Active } from '../events/shared'

/** One entry per line or comma, as a game's material is written. */
export const entries = (text: string) => text.split(/[\n,;]+/).map((e) => e.replace(/^[\s\-•*]+/, '').trim()).filter(Boolean)

/** A game's material: picked as on the meeting's list, which receives it when the file is saved. */
export function GameMaterial({ session, money, value, onChange, onAdd }: {
  session: Active
  money: boolean
  value: string
  onChange: (value: string) => void
  onAdd: (added: NewLine) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const list = entries(value)
  return (
    <div className="basis-full">
      <span>{t('fileMaterial')}</span>
      <ul>
        {list.map((e, i) => (
          <li key={i} className="flex min-h-11 items-center justify-between gap-2 border-b border-line">
            <span className="min-w-0 break-words">{e}</span>
            <button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-negative-soft hover:text-negative" aria-label={`${t('actRemove')} : ${e}`} onClick={() => onChange(list.filter((_, n) => n !== i).join('\n'))}>
              <Icon name="trash" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      {open ? (
        <>
          <MaterialPicker session={session} money={money} onAdd={onAdd} />
          <button type="button" className="text-link" onClick={() => setOpen(false)}>
            {t('matClose')}
          </button>
        </>
      ) : (
        <button type="button" className={`${buttonSecondary} mt-1`} onClick={() => setOpen(true)}>
          <Icon name="plus" />
          {t('matAdd')}
        </button>
      )}
    </div>
  )
}

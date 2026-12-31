import { useState, type FormEvent } from 'react'
import { useI18n } from '../../i18n/i18n'
import { fromStored, logTypes, toStored, type Item, type LogType } from '../../inventory/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill, quantityField, useQuantity } from './format'
import { MOVE_KEYS } from './labels'

/** How each kind of change affects what is available. */
const SIGN: Record<LogType, number> = { add: 1, use: -1, damage: -1, repair: 1, discard: 0, missing: -1 }

/** "We added / used / damaged this much": the figures follow. */
export function QuickLog({ item, busy, onLog }: {
  item: Item
  busy: boolean
  onLog: (type: LogType, quantity: number, note: string, expiry: string | null) => Promise<boolean>
}) {
  const { t } = useI18n()
  const show = useQuantity()
  const [chosen, setType] = useState<LogType>(item.kind === 'consumable' ? 'use' : 'add')
  const [quantity, setQuantity] = useState('1')
  const [note, setNote] = useState('')
  const [expiry, setExpiry] = useState('')
  const [done, setDone] = useState(false)
  // Repairing and throwing away only make sense when something is damaged.
  const types = logTypes(item.kind).filter((x) => item.damaged > 0 || (x !== 'repair' && x !== 'discard'))
  const type = types.includes(chosen) ? chosen : 'add'
  const limit = type === 'add' ? undefined : type === 'repair' || type === 'discard' ? item.damaged : item.available
  const after = fromStored(toStored(item.available) + SIGN[type] * toStored(Number(quantity) || 0))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setDone(false)
    if (await onLog(type, Number(quantity), note, type === 'add' ? expiry || null : null)) {
      setQuantity('1')
      setNote('')
      setExpiry('')
      setDone(true)
    }
  }

  return (
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => void submit(e)}>
      <fieldset className="sm:col-span-3">
        <legend className="mb-1 font-semibold">{t('invWhat')}</legend>
        <div className="flex flex-wrap gap-2">
          {types.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={x === type}
              className={x === type ? buttonPrimary : buttonSecondary}
              onClick={() => {
                setType(x)
                setDone(false)
              }}
            >
              {t(MOVE_KEYS[x])}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        {t('invQuantity')}
        <input
          {...quantityField(item.measure)}
          max={limit}
          className={field}
          value={quantity}
          onChange={(e) => {
            setQuantity(e.target.value)
            setDone(false)
          }}
        />
      </label>
      <label className="sm:col-span-2">
        {t('invNote')} ({t('invOptional')})
        <input maxLength={200} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {type === 'add' && (
        <label>
          {t('invExpiry')} ({t('invOptional')})
          <input type="date" className={field} value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </label>
      )}
      <p role="status" className="sm:col-span-3">
        {done ? (
          <strong className="text-positive">{t('saved')}</strong>
        ) : (
          after >= 0 && fill(t('invAfter'), { quantity: show(after, item.measure) })
        )}
      </p>
      <div className="sm:col-span-3">
        <button type="submit" className={buttonPrimary} disabled={busy}>
          {t('save')}
        </button>
      </div>
    </form>
  )
}

import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/i18n'
import type { MessageKey } from '../i18n/fr'
import { Icon } from './Icon'
import { ask, Confirmer } from './Confirm'

/** A short confirmation at the bottom of the screen, so that no action ends in silence. */
const EVENT = 'mls:toast'

interface Toast {
  message: MessageKey
  /** What was deleted: this message is then red, with a bin. */
  name?: string
  undo?: () => void
}
export const toast = (message: MessageKey = 'done', extra: Pick<Toast, 'name' | 'undo'> = {}) => window.dispatchEvent(new CustomEvent<Toast>(EVENT, { detail: { message, ...extra } }))

/** Every deletion: asked first, naming what goes, then said in red, with an undo where it can be put back. */
export const confirmDelete = (name: string, run: (action: () => Promise<unknown>) => Promise<boolean>, remove: () => Promise<unknown>, restore?: () => Promise<unknown>) =>
  void ask('', { name, danger: true }).then(async (yes) => {
    if (yes && (await run(remove))) toast('removed', { name, undo: restore && (() => void run(restore)) })
  })

export function Toaster() {
  const { t } = useI18n()
  const [shown, setShown] = useState<(Toast & { n: number }) | null>(null)
  useEffect(() => {
    let n = 0
    const on = (e: Event) => setShown({ ...(e as CustomEvent<Toast>).detail, n: ++n })
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  useEffect(() => {
    if (!shown) return
    // Long enough to read and reach the undo button.
    const timer = setTimeout(() => setShown(null), shown.name === undefined && !shown.undo ? 3500 : 8000)
    return () => clearTimeout(timer)
  }, [shown])
  // The live region stays in the page so that screen readers announce what appears in it.
  return (
    <>
    <Confirmer />
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-6 z-60 flex justify-center px-4 print:hidden">
      {shown && (
        <p key={shown.n} className={`screen-in flex max-w-full items-center gap-3 rounded-xl px-5 py-3 text-base font-bold text-white shadow-lift ${shown.name === undefined ? 'bg-ink' : 'bg-negative'}`}>
          <span className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full ${shown.name === undefined ? 'bg-positive' : 'bg-white text-negative'}`}>
            <Icon name={shown.name === undefined ? 'check' : 'trash'} className="size-4" />
          </span>
          <span className="min-w-0 break-words">{t(shown.message).replace('{name}', () => shown.name ?? '')}</span>
          {shown.undo && (
            <button
              type="button"
              className="pointer-events-auto -my-2 min-h-11 shrink-0 rounded-lg px-3 underline underline-offset-4"
              onClick={() => {
                setShown(null)
                shown.undo?.()
              }}
            >
              {t('undo')}
            </button>
          )}
        </p>
      )}
    </div>
    </>
  )
}

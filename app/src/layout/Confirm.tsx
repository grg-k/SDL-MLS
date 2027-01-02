import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/i18n'
import { Icon } from './Icon'

/** The site's own "are you sure?", for what cannot simply be undone. */
const EVENT = 'mls:ask'

interface Question {
  message: string
  /** Something about to be deleted: the question names it. */
  name?: string
  /** The words on the button that goes ahead. */
  action?: string
  /** Something is lost for good: the button and picture say so. */
  danger?: boolean
  answer: (yes: boolean) => void
}

export const ask = (message: string, options: Pick<Question, 'action' | 'danger' | 'name'> = {}) =>
  new Promise<boolean>((answer) => window.dispatchEvent(new CustomEvent<Question>(EVENT, { detail: { message, ...options, answer } })))

export function Confirmer() {
  const { t } = useI18n()
  const [question, setQuestion] = useState<Question | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const on = (e: Event) => setQuestion((e as CustomEvent<Question>).detail)
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  useEffect(() => {
    if (question) dialog.current?.showModal()
  }, [question])

  if (!question) return null
  const close = (yes: boolean) => {
    question.answer(yes)
    setQuestion(null)
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="ask-message"
      onCancel={() => close(false)}
      onClick={(e) => e.target === e.currentTarget && close(false)}
      // At the bottom on a phone, where the thumb is; in the middle otherwise.
      className="screen-in m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-ink/50 max-sm:mb-4"
    >
      <div className="p-6">
        <span className={`mb-4 inline-flex size-12 items-center justify-center rounded-full ${question.danger ? 'bg-negative-soft text-negative' : 'bg-primary-soft text-primary'}`}>
          <Icon name={question.danger ? 'trash' : 'alert'} className="size-6" />
        </span>
        <p id="ask-message" className="text-lg font-bold">
          {question.name === undefined ? question.message : t('askRemove').replace('{name}', () => question.name!)}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3 max-sm:flex-col-reverse">
          {/* First in reach of the keyboard, so that Enter never destroys anything. */}
          <button type="button" className="btn-secondary" autoFocus onClick={() => close(false)}>
            {t(question.danger ? 'keep' : 'cancel')}
          </button>
          <button type="button" className={question.danger ? 'btn bg-negative text-white' : 'btn-primary'} onClick={() => close(true)}>
            {question.action ?? t(question.name === undefined ? 'proceed' : 'actRemove')}
          </button>
        </div>
      </div>
    </dialog>
  )
}

import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/i18n'
import type { MessageKey } from '../i18n/fr'
import { Icon } from './Icon'

/** A short confirmation at the bottom of the screen, so that no action ends in silence. */
const EVENT = 'mls:toast'

export const toast = (message: MessageKey = 'done') => window.dispatchEvent(new CustomEvent<MessageKey>(EVENT, { detail: message }))

/** What a saved change touched flashes, so that it is plain to see what is different. */
function useHighlight() {
  useEffect(() => {
    if (!window.MutationObserver) return
    // The screen may change just before or just after the confirmation, so both are kept.
    let recent: { node: Node; at: number; path: string }[] = []
    let until = 0
    // The page it was saved on: going elsewhere is not a change to point at.
    let saved = ''
    const flash = (node: Node) => {
      let el = node instanceof Element ? node : node.parentElement
      if (!el || el.closest('form, button, [role="status"]')) return
      el = el.closest('li, tr, article, details, .panel, section') ?? el
      // Inside a closed box, the box's own heading is what can be seen.
      while (el.parentElement?.closest('details:not([open])')) el = el.parentElement.closest('details:not([open])')!
      if (!el.closest('#content') || el.classList.contains('changed')) return
      el.classList.add('changed')
      setTimeout(() => el.classList.remove('changed'), 4000)
    }
    const observer = new MutationObserver((records) => {
      const at = Date.now()
      const path = location.pathname + location.search
      const nodes = records.flatMap((r) => (r.type === 'childList' ? [...r.addedNodes] : [r.target])).filter((n) => document.getElementById('content')?.contains(n))
      // A whole screen being drawn is not a change to point at.
      if (nodes.length > 12) return
      if (at < until && path === saved) nodes.forEach(flash)
      recent = [...recent.filter((x) => at - x.at < 1500), ...nodes.map((node) => ({ node, at, path }))]
    })
    observer.observe(document.body, { subtree: true, childList: true, characterData: true })
    const on = () => {
      const now = Date.now()
      until = now + 2500
      saved = location.pathname + location.search
      for (const x of recent) if (now - x.at < 1500 && x.path === saved && x.node.isConnected) flash(x.node)
    }
    window.addEventListener(EVENT, on)
    return () => {
      observer.disconnect()
      window.removeEventListener(EVENT, on)
    }
  }, [])
}

export function Toaster() {
  const { t } = useI18n()
  const [shown, setShown] = useState<{ message: MessageKey; n: number } | null>(null)
  useHighlight()
  useEffect(() => {
    let n = 0
    const on = (e: Event) => setShown({ message: (e as CustomEvent<MessageKey>).detail, n: ++n })
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => setShown(null), 3500)
    return () => clearTimeout(timer)
  }, [shown])
  // The live region stays in the page so that screen readers announce what appears in it.
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-60 flex justify-center px-4 lg:bottom-6 print:hidden">
      {shown && (
        <p key={shown.n} className="screen-in flex items-center gap-3 rounded-xl bg-ink px-5 py-3 text-base font-bold text-white shadow-lift">
          <span className="inline-flex size-7 items-center justify-center rounded-full bg-positive">
            <Icon name="check" className="size-4" />
          </span>
          {t(shown.message)}
        </p>
      )}
    </div>
  )
}

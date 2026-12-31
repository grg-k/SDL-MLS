import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

/** A button in the top bar with a small panel under it. */
export function Popover({ label, button, className, children }: { label: string; button: ReactNode; className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const { pathname, search } = useLocation()
  const root = useRef<HTMLDivElement>(null)
  const id = useId()

  useEffect(() => setOpen(false), [pathname, search])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('pointerdown', outside)
      window.removeEventListener('keydown', escape)
    }
  }, [open])

  return (
    <div ref={root} className="sm:relative">
      <button type="button" className={className} aria-label={label} title={label} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open && (
        <div id={id} className="absolute top-full right-2 z-40 mt-1 w-[min(22rem,calc(100vw-1rem))] rounded-xl border border-line bg-white p-2 text-sm text-ink shadow-xl sm:right-0">
          {children}
        </div>
      )}
    </div>
  )
}

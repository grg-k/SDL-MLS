import { useEffect, useRef, useState } from 'react'
import { loadPhoto } from '../../data/photos'
import { Icon } from '../../layout/Icon'

const cache = new Map<string, Promise<string | null>>()

/** The item's picture in a list, read only once the line scrolls into view. */
export function Thumb({ itemId }: { itemId: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const box = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    let current = true
    const show = () => {
      let pending = cache.get(itemId)
      if (!pending) {
        // Kept for this visit; a replaced picture shows after a reload.
        pending = loadPhoto(itemId).catch(() => (cache.delete(itemId), null))
        cache.set(itemId, pending)
      }
      void pending.then((data) => current && setSrc(data))
    }
    if (typeof IntersectionObserver === 'undefined' || !box.current) {
      show()
      return () => void (current = false)
    }
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      seen.disconnect()
      show()
    })
    seen.observe(box.current)
    return () => {
      current = false
      seen.disconnect()
    }
  }, [itemId])

  return (
    <span ref={box} className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-canvas text-muted">
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Icon name="box" />}
    </span>
  )
}

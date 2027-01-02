import { useState, type KeyboardEvent, type PointerEvent } from 'react'

interface Drag {
  from: number
  to: number
  dy: number
  startY: number
  height: number
  middles: number[]
}

/**
 * A list reordered by dragging a row's handle: the row follows the finger or the mouse and the
 * others step aside to open a gap. The arrow keys move it one place. The rows are the children of a `ul`.
 */
export function useDragRows(move: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  /** Where row i stands while one is being dragged. */
  const placeOf = (i: number) => {
    if (!drag) return i
    if (i === drag.from) return drag.to
    if (i > drag.from && i <= drag.to) return i - 1
    if (i < drag.from && i >= drag.to) return i + 1
    return i
  }
  const row = (i: number) => ({
    rowClassName: drag ? (drag.from === i ? 'relative z-10 rounded-lg bg-white shadow-lift outline-2 outline-primary' : 'transition-transform duration-150') : '',
    style: drag ? { transform: `translateY(${drag.from === i ? drag.dy : (placeOf(i) - i) * drag.height}px)` } : undefined,
  })
  const handle = (i: number) => ({
    type: 'button' as const,
    className: 'inline-flex h-11 w-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-muted select-none hover:bg-primary-soft hover:text-primary active:cursor-grabbing',
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      const rows = [...e.currentTarget.closest('ul')!.children].map((li) => li.getBoundingClientRect())
      setDrag({ from: i, to: i, dy: 0, startY: e.clientY + window.scrollY, height: rows[i]!.height, middles: rows.map((r) => r.top + r.height / 2 + window.scrollY) })
    },
    onPointerMove: (e: PointerEvent) => {
      if (!drag) return
      // Near an edge of the screen, the page follows.
      if (e.clientY < 90) window.scrollBy(0, -12)
      else if (e.clientY > window.innerHeight - 60) window.scrollBy(0, 12)
      const dy = e.clientY + window.scrollY - drag.startY
      const middle = drag.middles[drag.from]! + dy
      setDrag({ ...drag, dy, to: drag.middles.filter((m, k) => k !== drag.from && m < middle).length })
    },
    onPointerUp: () => {
      if (drag && drag.to !== drag.from) move(drag.from, drag.to)
      setDrag(null)
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      if (!step) return
      e.preventDefault()
      const count = e.currentTarget.closest('ul')!.children.length
      if (i + step >= 0 && i + step < count) move(i, i + step)
    },
  })
  return { row, handle, placeOf }
}

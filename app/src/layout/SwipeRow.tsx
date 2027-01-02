import type { CSSProperties, ReactNode } from 'react'
import { useI18n } from '../i18n/i18n'
import { Icon } from './Icon'

/**
 * A list row that, on a touch screen, slides left to show edit and delete, as in a mail list.
 * There the row hides its own buttons with `pointer-coarse:hidden`; with a mouse it keeps them.
 */
export function SwipeRow({ name, onEdit, onRemove, disabled, className = '', rowClassName = '', style, children }: { name: string; onEdit?: () => void; onRemove?: () => void; disabled?: boolean; className?: string; rowClassName?: string; style?: CSSProperties; children: ReactNode }) {
  const { t } = useI18n()
  const act = (label: 'edit' | 'actRemove', icon: 'edit' | 'trash', colour: string, run: () => void) => (
    <button
      type="button"
      className={`flex w-20 items-center justify-center text-white ${colour}`}
      aria-label={`${t(label)} : ${name}`}
      disabled={disabled}
      onClick={(e) => {
        // The row closes first, so that what opens in it is on screen.
        e.currentTarget.closest('li')!.scrollLeft = 0
        run()
      }}
    >
      <Icon name={icon} className="size-6" />
    </button>
  )
  return (
    <li style={style} className={`${rowClassName} flex border-b border-line pointer-coarse:snap-x pointer-coarse:snap-mandatory pointer-coarse:overflow-x-auto pointer-coarse:[scrollbar-width:none]`}>
      <div className={`w-full min-w-0 shrink-0 snap-start pointer-coarse:sticky pointer-coarse:left-0 ${className}`}>{children}</div>
      {(onEdit || onRemove) && (
        <div className="relative z-10 ml-px hidden shrink-0 snap-end pointer-coarse:flex">
          {onEdit && act('edit', 'edit', 'bg-primary', onEdit)}
          {onRemove && act('actRemove', 'trash', 'bg-negative', onRemove)}
        </div>
      )}
    </li>
  )
}

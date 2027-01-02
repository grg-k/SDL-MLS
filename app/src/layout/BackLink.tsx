import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

/**
 * Goes back to the page one came from. Opened directly, with nothing behind it in the app,
 * it goes to `to` instead.
 */
export function BackLink({ to, confirm, className = '', children }: {
  to: string
  /** Asked before leaving, when something would be lost. */
  confirm?: () => Promise<boolean>
  className?: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const cameFromApp = useLocation().key !== 'default'
  const go = () => void (cameFromApp ? navigate(-1) : navigate(to))
  return (
    <Link
      to={to}
      className={`back-link ${className}`}
      onClick={(e) => {
        e.preventDefault()
        if (confirm) void confirm().then((yes) => yes && go())
        else go()
      }}
    >
      {children}
    </Link>
  )
}

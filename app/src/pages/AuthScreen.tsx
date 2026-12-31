import type { ReactNode } from 'react'
import { useBrandImage } from '../config/useBrandImage'
import { LanguageSwitch } from '../layout/LanguageSwitch'

export const field = 'field'
export const buttonPrimary = 'btn-primary'
export const buttonSecondary = 'btn-secondary'

export function AuthScreen({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const affiliate = useBrandImage('affiliate')
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4">
      <div className="self-end">
        <LanguageSwitch />
      </div>
      <section className="screen-in overflow-hidden rounded-2xl border border-line bg-white shadow-lift">
        <div className="p-6">{children}</div>
      </section>
      {footer}
      {affiliate.src && <img src={affiliate.src} alt={affiliate.alt} className="mx-auto w-28" />}
    </main>
  )
}

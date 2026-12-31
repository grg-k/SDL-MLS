import { useI18n } from '../i18n/i18n'

/** Placeholder blocks in the shape of a page while records arrive. */
export function Loading({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n()
  return (
    <div role="status" className="space-y-3 py-1">
      <span className="sr-only">{t('loading')}</span>
      <div className="skeleton h-8 w-48" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton h-16 w-full" />
      ))}
    </div>
  )
}

/** Something could not be read: say so and offer to try again. */
export function Failure() {
  const { t } = useI18n()
  return (
    <div role="alert" className="panel max-w-xl">
      <p className="mb-3 font-semibold text-negative">{t('genericError')}</p>
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
        {t('reload')}
      </button>
    </div>
  )
}

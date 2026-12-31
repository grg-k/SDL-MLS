import { useState } from 'react'
import { useAuth } from '../auth/context'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import { AuthScreen, buttonPrimary, buttonSecondary } from './AuthScreen'

/** Shown to signed-in people who have no access yet, or no longer. */
export function AccessStatus({ status }: { status: 'unverified' | 'pending' | 'disabled' | 'error' }) {
  const auth = useAuth()
  const { t } = useI18n()
  const [message, setMessage] = useState<MessageKey | null>(null)
  const run = (action: () => Promise<void>, done?: MessageKey) =>
    action().then(
      () => setMessage(done ?? null),
      () => setMessage('genericError'),
    )
  const copy = {
    unverified: ['verifyTitle', 'verifyBody'],
    pending: ['pendingTitle', 'pendingBody'],
    disabled: ['disabledTitle', 'disabledBody'],
    error: ['genericError', 'genericError'],
  } as const
  const [title, body] = copy[status]
  const email = 'identity' in auth.session ? auth.session.identity.email : null

  return (
    <AuthScreen>
      <h1 className="text-lg font-bold">{t(title)}</h1>
      {status !== 'error' && <p className="mt-2 text-sm text-muted">{t(body)}</p>}
      {email && <p className="mt-2 text-sm font-semibold break-all">{email}</p>}
      <div className="mt-5 flex flex-col gap-3 text-sm">
        {status !== 'disabled' && (
          <button type="button" className={buttonPrimary} onClick={() => void run(auth.refresh)}>
            {t('checkAgain')}
          </button>
        )}
        {status === 'unverified' && (
          <button type="button" className={buttonSecondary} onClick={() => void run(auth.resendVerification, 'sent')}>
            {t('resend')}
          </button>
        )}
        <button type="button" className={buttonSecondary} onClick={() => void run(auth.signOut)}>
          {t('signOut')}
        </button>
      </div>
      <p role="status" className="mt-3 text-sm empty:hidden">
        {message && t(message)}
      </p>
    </AuthScreen>
  )
}

import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useBrandImage } from '../config/useBrandImage'
import { isConfigured, usingEmulators } from '../firebase/app'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import { AuthScreen, buttonPrimary, buttonSecondary, field } from './AuthScreen'

const DevAccounts = import.meta.env.DEV && usingEmulators ? lazy(() => import('../auth/DevAccounts')) : null

const CLOSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']

function errorKey(error: unknown): MessageKey | null {
  const code = (error as { code?: string }).code ?? ''
  if (CLOSED.includes(code)) return null
  if (code === 'auth/email-already-in-use') return 'emailInUse'
  if (code === 'auth/weak-password') return 'weakPassword'
  return 'signInFailed'
}

export function Login() {
  const auth = useAuth()
  const { t } = useI18n()
  const [registering, setRegistering] = useState(false)
  const [message, setMessage] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const wordmark = useBrandImage('wordmark')

  if (auth.session.status !== 'signedOut' && auth.session.status !== 'loading') {
    return <Navigate to="/dashboard" replace />
  }

  const run = async (action: () => Promise<void>, done?: MessageKey) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      if (done) setMessage(done)
    } catch (error) {
      setMessage(errorKey(error))
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void run(() => (registering ? auth.register(name.trim(), email, password) : auth.signIn(email, password)))
  }

  return (
    <AuthScreen
      footer={
        DevAccounts && (
          <Suspense fallback={null}>
            <DevAccounts onError={() => setMessage('signInFailed')} />
          </Suspense>
        )
      }
    >
      {wordmark.src && <img src={wordmark.src} alt={wordmark.alt} className="mx-auto max-h-32 w-full max-w-72 object-contain" />}
      <h1 className="mt-2 text-center text-sm text-muted">{t('privatePortal')}</h1>
      {!isConfigured && <p role="alert">{t('notConfigured')}</p>}
      <form onSubmit={submit} className="mt-5 text-sm">
        <fieldset disabled={busy || !isConfigured} className="flex flex-col gap-3">
          {registering && (
            <label>
              {t('fullName')}
              <input required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} />
            </label>
          )}
          <label>
            {t('email')}
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
          </label>
          <label>
            {t('password')}
            <input
              type={visible ? 'text' : 'password'}
              required
              minLength={registering ? 8 : undefined}
              autoComplete={registering ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
            />
            {registering && <span className="text-xs text-muted">{t('passwordRule')}</span>}
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" className="size-5" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
            {t('showPassword')}
          </label>
          <button type="submit" className={buttonPrimary}>
            {t(registering ? 'createAccount' : 'signIn')}
          </button>
          <button type="button" className={buttonSecondary} onClick={() => void run(auth.signInWithGoogle)}>
            {t('signInGoogle')}
          </button>
          <div className="flex flex-wrap justify-between gap-2 text-primary">
            <button type="button" className="min-h-11 underline" onClick={() => setRegistering(!registering)}>
              {t(registering ? 'haveAccount' : 'createAccount')}
            </button>
            {!registering && (
              <button
                type="button"
                className="min-h-11 underline"
                onClick={() =>
                  email ? void run(() => auth.resetPassword(email), 'resetSent') : setMessage('enterEmailFirst')
                }
              >
                {t('forgotPassword')}
              </button>
            )}
          </div>
        </fieldset>
      </form>
      <p role="status" className="mt-3 text-center text-sm font-medium text-negative empty:hidden">
        {message && t(message)}
      </p>
      <p className="mt-3 text-center text-xs text-muted">{t('approvalNotice')}</p>
    </AuthScreen>
  )
}

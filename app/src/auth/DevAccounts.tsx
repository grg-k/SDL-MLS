// Local testing shortcut. Imported only in development builds that use the emulators.
import { GoogleAuthProvider, signInWithCredential, signInWithEmailAndPassword } from 'firebase/auth'
import data from '../../scripts/dev-accounts.json'
import { auth } from '../firebase/app'
import { useI18n } from '../i18n/i18n'

export default function DevAccounts({ onError }: { onError: () => void }) {
  const { t } = useI18n()
  const enter = (account: (typeof data.accounts)[number]) => {
    const attempt =
      account.provider === 'google'
        ? // The Auth emulator accepts an unsigned stand-in for a Google token.
          signInWithCredential(
            auth,
            GoogleAuthProvider.credential(
              JSON.stringify({ sub: account.key, email: account.email, email_verified: true }),
            ),
          )
        : signInWithEmailAndPassword(auth, account.email, data.password)
    attempt.catch(onError)
  }
  return (
    <section className="rounded-2xl border border-dashed border-accent bg-accent/10 p-4">
      <h2 className="text-sm font-bold">{t('localTest')}</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {data.accounts.map((account) => (
          <button
            key={account.key}
            type="button"
            onClick={() => enter(account)}
            className="min-h-11 rounded-lg border border-line bg-white px-2 py-1 text-left text-xs"
          >
            <span className="block font-semibold">
              {t(account.key === 'owner' ? 'platformOwner' : ((account.role ?? 'pendingRequests') as 'groupLeader'))}
              {account.enabled === false && ` (${t('disabled')})`}
            </span>
            <span className="block text-muted">{account.name}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

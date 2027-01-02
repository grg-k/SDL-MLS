import { isManager, leadsUnits } from '../auth/model'
import { BackupButton } from './BackupRow'
import { useState, type ReactNode } from 'react'
import { useAuth } from '../auth/context'
import { ImageError } from '../data/assets'
import { removeAvatar, saveAvatar, useAvatar } from '../data/avatars'
import { offlineEnabled, setOffline } from '../firebase/offline'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import { Avatar } from '../layout/Avatar'
import { Icon } from '../layout/Icon'
import { LanguageSwitch } from '../layout/LanguageSwitch'
import { useOverview } from '../layout/Overview'
import { toast } from '../layout/toast'
import { PageTitle } from './Page'
import { ask } from '../layout/Confirm'

/** One setting: what it is, a line of help, and its control. */
function Row({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-4 first:border-t-0">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-base font-bold">{title}</p>
        {help && <p className="mt-0.5 text-muted">{help}</p>}
      </div>
      {children}
    </div>
  )
}

/** The picture with the buttons that change it. */
function Picture({ uid, name }: { uid: string; name: string }) {
  const { t } = useI18n()
  const src = useAvatar(uid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  const run = async (action: () => Promise<unknown>, done = () => toast('saved')) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      done()
    } catch (e) {
      setError(e instanceof ImageError ? 'accPhotoBad' : 'genericError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <Avatar src={src} name={name} className="size-28 text-3xl" />
      <label className={`btn-secondary cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-accent ${busy ? 'opacity-55' : ''}`}>
        {t(busy ? 'loading' : src ? 'accPhotoChange' : 'accPhotoAdd')}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            // Cleared so that choosing the same file again is noticed.
            e.target.value = ''
            if (file) void run(() => saveAvatar(uid, file))
          }}
        />
      </label>
      {src && (
        <button type="button" className="min-h-11 font-bold text-negative underline" disabled={busy} onClick={() => void ask('', { name: t('accPhotoName'), danger: true }).then((yes) => void (yes && run(() => removeAvatar(uid), () => toast('removed', { name: t('accPhotoName') }))))}>
          {t('accPhotoRemove')}
        </button>
      )}
      <p role="alert" className="max-w-56 text-center font-semibold text-negative empty:hidden">
        {error && t(error)}
      </p>
    </div>
  )
}

export function Account() {
  const { session, signOut, resetPassword } = useAuth()
  const overview = useOverview()
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  if (session.status !== 'active') return null
  const { identity, access, isOwner } = session
  const name = overview?.name ?? ''
  const roles = [isOwner && t('platformOwner'), access?.enabled && t(access.role)].filter(Boolean) as string[]
  // The Chef de Groupe works with every unit: naming them all would say nothing.
  const units = access?.enabled && access.unitIds.length > 0 ? (overview?.myUnits ?? []).filter((u) => access.unitIds.includes(u.id)) : []

  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title={t('account')} />

      <section className="panel flex flex-wrap items-center gap-4">
        <Picture uid={identity.uid} name={name || identity.email || '?'} />
        <div className="min-w-0 flex-1 basis-40">
          {name && <h2 className="text-2xl font-bold">{name}</h2>}
          <p className="break-all text-base text-muted">{identity.email}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {roles.map((r) => (
              <li key={r} className="chip bg-primary-soft py-1 text-sm text-primary">{r}</li>
            ))}
            {units.map((u) => (
              <li key={u.id} className="chip bg-positive-soft py-1 text-sm text-positive">{u.name}</li>
            ))}
          </ul>
        </div>
      </section>

      <section className="panel mt-4 !py-1">
        <Row title={t('language')}>
          <LanguageSwitch />
        </Row>
        {identity.provider === 'password' && identity.email && (
          <Row title={t('password')} help={t('accPasswordHelp')}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setFailed(false)
                resetPassword(identity.email!).then(() => toast('resetSent'), () => setFailed(true))
              }}
            >
              {t('accPasswordChange')}
            </button>
            {failed && <p role="alert" className="w-full font-semibold text-negative">{t('genericError')}</p>}
          </Row>
        )}
        {(isManager(session) || leadsUnits(session)) && (
          <Row title={t('bakTitle')} help={t(isManager(session) ? 'bakGroupHelp' : 'bakUnitHelp')}>
            <BackupButton session={session} />
          </Row>
        )}
        <Row title={t('offTitle')} help={t('offHelp')}>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
            <input type="checkbox" className="peer sr-only" checked={offlineEnabled()} onChange={(e) => setOffline(e.target.checked)} />
            <span
              aria-hidden="true"
              className="relative h-8 w-14 shrink-0 rounded-full bg-muted/40 transition-colors after:absolute after:top-1 after:left-1 after:size-6 after:rounded-full after:bg-white after:shadow-card after:transition-[translate] peer-checked:bg-positive peer-checked:after:translate-x-6 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
            />
            <span className="sr-only">{t('offEnable')}</span>
          </label>
        </Row>
      </section>

      <button type="button" className="btn-danger mt-4 w-full" onClick={() => void signOut()}>
        <Icon name="external" />
        {t('signOut')}
      </button>
    </div>
  )
}

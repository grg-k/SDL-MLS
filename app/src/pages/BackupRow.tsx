import { useState } from 'react'
import { isManager, ledUnits, type Session } from '../auth/model'
import { exportBackup } from '../backup/export'
import { exportUnitBackup } from '../backup/unit'
import { logBackup } from '../data/audit'
import { db } from '../firebase/app'
import { useI18n } from '../i18n/i18n'
import { toast } from '../layout/toast'
import { ask } from '../layout/Confirm'

/** The download button: the whole group for the Chef de Groupe, their own unit for its chiefs. */
export function BackupButton({ session }: { session: Extract<Session, { status: 'active' }> }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const download = async () => {
    if (!(await ask(t('bakConfirm')))) return
    setBusy(true)
    setFailed(false)
    try {
      await logBackup(session.identity.uid)
      const backup = isManager(session) ? await exportBackup(db) : await exportUnitBackup(db, ledUnits(session))
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `mls-backup-${backup.exportedAt.slice(0, 19).replaceAll(':', '-')}.json`
      link.click()
      URL.revokeObjectURL(url)
      toast('saved')
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="btn-secondary" disabled={busy} onClick={() => void download()}>
        {busy ? t('loading') : t('bakDownload')}
      </button>
      {failed && <p role="alert" className="w-full font-semibold text-negative">{t('genericError')}</p>}
    </>
  )
}

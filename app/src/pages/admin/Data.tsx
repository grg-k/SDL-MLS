import { useEffect, useState } from 'react'
import { BackupError, parseBackup, summarize, type Backup } from '../../backup/format'
import { loadAudit, loadUserNames, type AuditEntry } from '../../data/audit'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { fill } from '../inventory/format'
import { Card } from './ui'
import { Loading } from '../../layout/States'

const ACTION_KEYS: Record<string, MessageKey> = {
  'access.grant': 'audGrant',
  'access.update': 'audUpdate',
  'access.claim': 'audClaim',
  'backup.export': 'audBackup',
}

function Summary({ backup }: { backup: Backup }) {
  const { language, t } = useI18n()
  return (
    <div role="status" className="mt-2">
      <p className="font-semibold">
        {fill(t('bakContains'), { n: String(Object.keys(backup.documents).length), date: new Date(backup.exportedAt).toLocaleString(dateLocale(language)) })}
      </p>
      <p className="text-muted">
        {summarize(backup.documents)
          .map(([name, count]) => `${name} : ${count}`)
          .join(' · ')}
      </p>
    </div>
  )
}

/** Looks inside a backup file before it is restored. Downloading one is the leaders', from their account. */
function CheckBackup() {
  const { t } = useI18n()
  const [checked, setChecked] = useState<Backup | null>(null)
  const [problem, setProblem] = useState('')

  const check = async (file: File) => {
    setProblem('')
    setChecked(null)
    try {
      setChecked(parseBackup(await file.text()))
    } catch (error) {
      setProblem(`${t('bakInvalid')} ${error instanceof BackupError ? `(${error.message})` : ''}`)
    }
  }

  return (
    <Card title={t('bakCheck')}>
      <label className="block">
        {t('bakChoose')}
        <input
          type="file"
          accept="application/json,.json"
          className="mt-1 block min-h-11 w-full"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void check(file)
          }}
        />
      </label>
      {checked && <Summary backup={checked} />}
      <p className="mt-2 text-muted">{t('bakRestore')}</p>
      <p role="alert" className="font-semibold text-negative empty:hidden">
        {problem}
      </p>
    </Card>
  )
}

function AuditLog() {
  const { language, t } = useI18n()
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [names, setNames] = useState<Record<string, string>>({})
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    Promise.all([loadAudit(), loadUserNames()]).then(
      ([list, users]) => {
        setEntries(list)
        setNames(users)
      },
      () => setFailed(true),
    )
  }, [])

  const who = (uid: string) => names[uid] ?? uid
  return (
    <Card title={t('audTitle')}>
      <p className="mb-2 text-muted">{t('audHelp')}</p>
      {failed ? (
        <p role="alert">{t('genericError')}</p>
      ) : !entries ? (
        <Loading />
      ) : entries.length === 0 ? (
        <p className="text-muted">{t('audNone')}</p>
      ) : (
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="border-t border-line py-2">
              <strong>{who(e.actorUid)}</strong> · {ACTION_KEYS[e.action] ? t(ACTION_KEYS[e.action]!) : e.action}
              {e.entityId !== e.actorUid && ` : ${who(e.entityId)}`}
              <span className="block text-muted">{e.date?.toLocaleString(dateLocale(language))}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export function Data() {
  return (
    <>
      <CheckBackup />
      <AuditLog />
    </>
  )
}

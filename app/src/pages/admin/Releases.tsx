import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { defaultConfig, useConfigStore } from '../../config/config'
import { diff } from '../../config/diff'
import { siteConfigSchema } from '../../config/schema'
import { loadVersions, publishConfig, type Version } from '../../data/config'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { buttonSecondary } from '../AuthScreen'
import { Card } from './ui'
import { Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

export function Releases() {
  const { session } = useAuth()
  const { revisionId } = useConfigStore()
  const { language, t } = useI18n()
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(() => loadVersions().then(setVersions, () => setMessage('cfgFailed')), [])
  useEffect(() => void reload(), [reload, revisionId])

  if (session.status !== 'active') return null

  const rollback = async (version: Version) => {
    const parsed = siteConfigSchema.safeParse(version.configuration)
    if (!parsed.success || !(await ask(t('cfgConfirmRollback')))) return
    try {
      // Rollback never rewrites history: it publishes the old settings as a new version.
      await publishConfig(session.identity.uid, parsed.data, revisionId)
      setMessage('cfgPublished')
      await reload()
    } catch {
      setMessage('cfgFailed')
    }
  }

  return (
    <>
    <Card title={t('quoTitle')}>
      <ul className="list-disc space-y-1 pl-5">
        {(['quoStorage', 'quoReads', 'quoWrites', 'quoHosting', 'quoBilling', 'quoBackup'] as const).map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
      <p className="mt-2 text-muted">{t('quoCheck')}</p>
      <Link to="/admin/data" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
        {t('bakTitle')}
      </Link>
    </Card>
    <Card title={t('cfgHistory')}>
      <p role="status" className="font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {!versions ? (
        <Loading />
      ) : versions.length === 0 ? (
        <p className="text-muted">{t('cfgNoVersions')}</p>
      ) : (
        <ol>
          {versions.map((v, i) => {
            const previous = versions.find((x) => x.id === v.previousRevision)?.configuration ?? defaultConfig
            const valid = siteConfigSchema.safeParse(v.configuration).success
            return (
              <li key={v.id} className="border-t border-line py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>
                    v{versions.length - i} · {v.publishedAt?.toLocaleString(dateLocale(language))}
                    {v.id === revisionId && <span className="ml-2 rounded-full bg-positive px-2 py-1 text-xs text-white">{t('cfgCurrent')}</span>}
                  </strong>
                  <span className="flex flex-wrap gap-2">
                    <button type="button" className={buttonSecondary} aria-expanded={open === v.id} onClick={() => setOpen(open === v.id ? null : v.id)}>
                      {t('cfgChanges')}
                    </button>
                    {v.id !== revisionId && (
                      <button type="button" className={buttonSecondary} disabled={!valid} onClick={() => void rollback(v)}>
                        {t(valid ? 'cfgRollback' : 'cfgInvalidVersion')}
                      </button>
                    )}
                  </span>
                </div>
                {open === v.id && (
                  <ul className="mt-2 space-y-1 break-all">
                    {diff(previous, v.configuration).map((d) => (
                      <li key={d.path}>
                        <span className="font-semibold">{d.path}</span> : <del>{d.before}</del> → <ins>{d.after}</ins>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </Card>
    </>
  )
}

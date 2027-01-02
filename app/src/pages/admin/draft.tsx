import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../../auth/context'
import { useConfigStore } from '../../config/config'
import { siteConfigSchema, type SiteConfig } from '../../config/schema'
import { discardDraft, loadDraft, publishConfig, saveDraft, type Draft } from '../../data/config'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { ask } from '../../layout/Confirm'

interface DraftStore {
  draft: SiteConfig
  /** Apply a change to a copy of the draft. */
  edit: (change: (config: SiteConfig) => void) => void
}

const DraftContext = createContext<DraftStore | null>(null)
export const useDraft = () => useContext(DraftContext)!

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const keys = Object.keys(a)
  return (
    keys.length === Object.keys(b).length &&
    keys.every((k) => same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
  )
}

export function DraftProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const { published, revisionId, setPreview, previewing } = useConfigStore()
  const { t } = useI18n()
  // null: nothing edited, so the published settings are what is shown.
  const [work, setWork] = useState<Draft | null>(null)
  const [dirty, setDirty] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [message, setMessage] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadDraft().then(
      (stored) => {
        setWork(stored)
        setLoaded(true)
      },
      () => setMessage('cfgFailed'),
    )
  }, [])

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [dirty])

  const draft = work?.configuration ?? published
  const base = work ? work.baseRevision : revisionId
  const edit = useCallback(
    (change: (config: SiteConfig) => void) => {
      setWork((current) => {
        const configuration = structuredClone(current?.configuration ?? published)
        change(configuration)
        return { configuration, baseRevision: current ? current.baseRevision : revisionId }
      })
      setDirty(true)
      setMessage(null)
    },
    [published, revisionId],
  )

  // While previewing, further edits show at once.
  useEffect(() => {
    if (previewing && work && siteConfigSchema.safeParse(work.configuration).success) setPreview(work.configuration)
  }, [work, previewing, setPreview])

  if (session.status !== 'active') return null
  const uid = session.identity.uid
  const check = siteConfigSchema.safeParse(draft)
  const stale = work !== null && base !== revisionId
  const changed = !same(draft, published)

  const run = async (action: () => Promise<void>, done: MessageKey | null) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      setMessage(done)
    } catch {
      setMessage('cfgFailed')
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      await saveDraft(uid, { configuration: draft, baseRevision: base })
      setWork({ configuration: draft, baseRevision: base })
      setDirty(false)
    }, 'cfgDraftSaved')
  const publish = async () => {
    if (!(await ask(t('cfgConfirmPublish')))) return
    void run(async () => {
      await publishConfig(uid, draft, base)
      setPreview(null)
      setWork(null)
      setDirty(false)
    }, 'cfgPublished')
  }
  const discard = async () => {
    if (!(await ask(t('cfgConfirmDiscard'), { danger: true }))) return
    void run(async () => {
      await discardDraft()
      setPreview(null)
      setWork(null)
      setDirty(false)
    }, null)
  }

  if (!loaded) return <p role="status">{t(message ?? 'loading')}</p>

  return (
    <DraftContext value={{ draft, edit }}>
      {/* The page title stays first; the save and publish bar sits just under it. */}
      <div className="flex flex-col [&>h1]:-order-2">
      <div className="-order-1 mb-4 rounded-2xl border border-line bg-white p-4 text-sm">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonSecondary} disabled={busy || !dirty || !check.success} onClick={() => void save()}>
            {t('cfgSaveDraft')}
          </button>
          <button type="button" className={buttonSecondary} disabled={!check.success || !changed} onClick={() => setPreview(draft)}>
            {t('cfgPreview')}
          </button>
          <button type="button" className={buttonPrimary} disabled={busy || !check.success || !changed || stale} onClick={publish}>
            {t('cfgPublish')}
          </button>
          <button type="button" className={buttonSecondary} disabled={busy || !work} onClick={discard}>
            {t('cfgDiscard')}
          </button>
        </div>
        <p role="status" className="mt-2 font-medium">
          {t(message ?? (stale ? 'cfgStale' : dirty ? 'cfgUnsaved' : work ? 'cfgDraftSaved' : 'cfgNoChanges'))}
        </p>
        {!check.success && (
          <div role="alert" className="mt-2 text-negative">
            {t('cfgInvalid')}
            <ul className="list-disc pl-5">
              {check.error.issues.slice(0, 6).map((issue, i) => (
                <li key={i}>
                  {issue.path.join(' › ')}
                  {issue.message === 'contrast' && ` : ${t('cfgContrast')}`}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {children}
      </div>
    </DraftContext>
  )
}

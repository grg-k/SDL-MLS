import { useState } from 'react'
import { createMembers } from '../../data/members'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { HEADERS, planImport, type ImportRow } from '../../members/csv'
import type { Member, Org } from '../../members/model'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { downloadCsv } from './download'

export function ImportPanel(props: {
  uid: string
  org: Org
  existing: Member[]
  allowed: (unitId: string) => boolean
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [duplicates, setDuplicates] = useState(false)
  const [message, setMessage] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)

  const read = async (file: File) => {
    setRows(null)
    setMessage(null)
    const result = file.size > 500_000 ? 'mbrErrTooMany' : planImport(await file.text(), props.org, props.existing, props.allowed)
    if (typeof result === 'string') setMessage(result)
    else setRows(result)
  }

  const rejected = rows?.filter((r) => r.problem) ?? []
  const repeated = rows?.filter((r) => r.duplicate) ?? []
  const ready = rows?.filter((r) => !r.problem && (duplicates || !r.duplicate)) ?? []

  const confirm = async () => {
    setBusy(true)
    try {
      await createMembers(props.uid, ready.map((r) => r.member))
      setMessage('mbrImported')
    } catch {
      setMessage('mbrImportFailed')
    }
    // Always reload, so a partial import is visible before any retry.
    setRows(null)
    setBusy(false)
    props.onDone()
  }

  return (
    <section className="mb-4 rounded-2xl border border-line bg-white p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold">{t('mbrImport')}</h2>
        <button type="button" className={buttonSecondary} onClick={props.onClose}>
          {t('cancel')}
        </button>
      </div>
      <p className="my-2 text-muted">{t('mbrImportHelp')}</p>
      <button type="button" className={buttonSecondary} onClick={() => downloadCsv('membres-modele.csv', [[...HEADERS]])}>
        {t('mbrTemplate')}
      </button>
      <label className="mt-3 block">
        {t('mbrFile')}
        <input
          type="file"
          accept=".csv,text/csv"
          className="mt-1 block min-h-11 w-full"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
      </label>
      <p role="status" className="mt-2 font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {rows && (
        <>
          <p className="mt-2 font-semibold">
            {t('mbrReady')} : {ready.length} · {t('mbrRejected')} : {rejected.length} · {t('mbrDuplicates')} : {repeated.length}
          </p>
          <ul className="my-2 max-h-64 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.line} className="flex flex-wrap justify-between gap-2 border-t border-line py-1">
                <span>
                  {t('mbrLine')} {r.line} : {r.member.firstName} {r.member.lastName}
                </span>
                {r.problem ? (
                  <span className="text-negative">{t(r.problem)}</span>
                ) : (
                  r.duplicate && <span className="text-muted">{t('mbrDuplicates')}</span>
                )}
              </li>
            ))}
          </ul>
          {repeated.length > 0 && (
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" checked={duplicates} onChange={(e) => setDuplicates(e.target.checked)} />
              {t('mbrIncludeDuplicates')}
            </label>
          )}
          <button type="button" className={buttonPrimary} disabled={busy || ready.length === 0} onClick={() => void confirm()}>
            {t('mbrConfirmImport')} ({ready.length})
          </button>
        </>
      )}
    </section>
  )
}

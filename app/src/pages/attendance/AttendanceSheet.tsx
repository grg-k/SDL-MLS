import { isCp } from '../../auth/model'
import { BackLink } from '../../layout/BackLink'
import { toast, confirmDelete } from '../../layout/toast'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { newRecords, STATUSES, tally, type Entry, type Sheet, type Status } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { deleteSheet, loadSheet, reopenSheet, saveSheet, SheetConflict } from '../../data/attendance'
import { loadEntries, type Entry as CatalogEntry } from '../../data/catalogs'
import { loadMembers } from '../../data/members'
import { loadOrg } from '../../data/org'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { canEditUnit, type Org } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { card, PageTitle } from '../Page'
import { STATUS_KEYS, STATUS_STYLES } from './labels'
import { Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

export function AttendanceSheet() {
  const { sessionId = '' } = useParams()
  const { session } = useAuth()
  const { language, t } = useI18n()
  const navigate = useNavigate()
  const [data, setData] = useState<{ sheet: Sheet; org: Org; reasons: CatalogEntry[] } | 'missing' | null>(null)
  const [records, setRecords] = useState<Record<string, Entry>>({})
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(async () => {
    if (session.status !== 'active') return
    try {
      const [sheet, org, reasons] = await Promise.all([loadSheet(sessionId), loadOrg(session), loadEntries('absenceReasons')])
      if (!sheet) return setData('missing')
      setData({ sheet, org, reasons })
      setRecords(sheet.records)
      setDirty(false)
    } catch {
      // Outside this person's scope: same answer as a missing sheet.
      setData('missing')
    }
  }, [session, sessionId])
  useEffect(() => void reload(), [reload])

  // Private offline storage is off, so closing the tab would lose unsaved marks.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  if (session.status !== 'active') return null
  if (data === null) return <Loading />
  if (data === 'missing') return <PageTitle title={t('pageNotFound')} />

  const { sheet, org, reasons } = data
  const uid = session.identity.uid
  const leader = canEditUnit(session, sheet.unitId)
  // The Chef de Groupe reads sheets; the unit's chiefs and the sous-unité's CP take attendance.
  const takes = leader || (isCp(session) && sheet.subUnitId !== null && session.access!.subUnitIds.includes(sheet.subUnitId))
  const draft = sheet.state === 'draft' && takes
  const count = tally(Object.values(records))

  const mark = (id: string, change: Partial<Entry>) => {
    setRecords((all) => ({ ...all, [id]: { ...all[id]!, ...change } }))
    setDirty(true)
    setMessage(null)
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      await reload()
      toast('saved')
    } catch (error) {
      setMessage(error instanceof SheetConflict ? 'attConflict' : 'genericError')
    }
    setBusy(false)
  }

  const markRest = () => {
    setRecords((all) =>
      Object.fromEntries(Object.entries(all).map(([id, e]) => [id, e.status === 'unmarked' ? { ...e, status: 'present' as const } : e])),
    )
    setDirty(true)
  }

  const addNewMembers = async () => {
    try {
      const fresh = newRecords(await loadMembers(session), sheet.unitId, sheet.subUnitId)
      const missing = Object.keys(fresh).filter((id) => !records[id])
      if (missing.length) {
        setRecords((all) => ({ ...fresh, ...all }))
        setDirty(true)
      }
    } catch {
      setMessage('genericError')
    }
  }

  const groups = new Map<string | null, [string, Entry][]>()
  for (const item of Object.entries(records).sort((a, b) => a[1].name.localeCompare(b[1].name))) {
    groups.set(item[1].subUnitId, [...(groups.get(item[1].subUnitId) ?? []), item])
  }
  const order = (id: string | null) => {
    const at = org.subUnits.findIndex((s) => s.id === id)
    return at < 0 ? org.subUnits.length : at
  }

  return (
    <>
      <BackLink to="/attendance" confirm={dirty ? () => ask(t('attConfirmLeave')) : undefined}>
        ← {t('attBack')}
      </BackLink>
      <PageTitle title={sheet.title} />
      <p className="-mt-4 mb-3 text-sm text-muted">
        {new Date(`${sheet.date}T12:00:00`).toLocaleDateString(dateLocale(language))} · {org.units.find((u) => u.id === sheet.unitId)?.name} ·{' '}
        {t(sheet.state === 'draft' ? 'attDraft' : 'attFinal')}
      </p>

      <ul className="mb-3 flex flex-wrap gap-2 text-sm">
        {([...STATUSES, 'unmarked'] as Status[]).map((s) => (
          <li key={s} className={`rounded-full border px-3 py-1 font-semibold ${STATUS_STYLES[s]}`}>
            {t(STATUS_KEYS[s])} : {count[s]}
          </li>
        ))}
      </ul>

      {draft && (
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <button type="button" className={buttonSecondary} onClick={markRest} disabled={count.unmarked === 0}>
            {t('attMarkAll')}
          </button>
          <button type="button" className={buttonSecondary} onClick={() => void addNewMembers()}>
            {t('attRefresh')}
          </button>
        </div>
      )}

      {[...groups].sort((a, b) => order(a[0]) - order(b[0])).map(([subUnitId, items]) => (
        <section key={subUnitId ?? ''} className={card}>
          <h2 className="text-base font-bold">{org.subUnits.find((s) => s.id === subUnitId)?.name ?? t('mbrNoSubUnit')}</h2>
          <ul>
            {items.map(([id, entry]) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:mt-2">
                <strong>{entry.name}</strong>
                <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                  {draft ? (
                    <div role="group" aria-label={entry.name} className="grid flex-1 grid-cols-4 gap-1 sm:flex sm:flex-none">
                      {STATUSES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={entry.status === s}
                          // Pressing the chosen status again clears it.
                          onClick={() => mark(id, { status: entry.status === s ? 'unmarked' : s, reasonId: null })}
                          className={`min-h-11 rounded-lg border px-2 text-xs font-semibold sm:min-w-20 ${STATUS_STYLES[entry.status === s ? s : 'unmarked']}`}
                        >
                          {t(STATUS_KEYS[s])}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLES[entry.status]}`}>
                      {t(STATUS_KEYS[entry.status])}
                    </span>
                  )}
                  {(entry.status === 'absent' || entry.status === 'excused') &&
                    (draft ? (
                      <select
                        aria-label={`${t('attReason')} : ${entry.name}`}
                        className={`${field} mt-0 w-auto`}
                        value={entry.reasonId ?? ''}
                        onChange={(e) => mark(id, { reasonId: e.target.value || null })}
                      >
                        <option value="">{t('attNoReason')}</option>
                        {reasons
                          .filter((r) => r.active || r.id === entry.reasonId)
                          .map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label[language]}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <span className="text-muted">{reasons.find((r) => r.id === entry.reasonId)?.label[language]}</span>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-canvas py-3 text-sm">
        {draft ? (
          <>
            <button type="button" className={buttonPrimary} disabled={busy || !dirty} onClick={() => void run(() => saveSheet(uid, sheet, records, 'draft'))}>
              {t('save')}
            </button>
            <button
              type="button"
              className={buttonSecondary}
              disabled={busy}
              onClick={() => {
                void (count.unmarked ? ask(t('attConfirmUnmarked')) : Promise.resolve(true)).then((yes) => void (yes && run(() => saveSheet(uid, sheet, records, 'finalized'))))
              }}
            >
              {t('attFinalize')}
            </button>
            {leader && (
              <button
                type="button"
                className={buttonSecondary}
                disabled={busy}
                onClick={() => {
                  confirmDelete(
                    sheet.title,
                    (remove) =>
                      remove().then(
                        () => true,
                        () => {
                          setMessage('genericError')
                          return false
                        },
                      ),
                    () => deleteSheet(sheet.id).then(() => navigate('/attendance')),
                  )
                }}
              >
                {t('attDelete')}
              </button>
            )}
          </>
        ) : (
          leader && (
            <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => reopenSheet(uid, sheet))}>
              {t('attReopen')}
            </button>
          )
        )}
        <p role="status" className="font-semibold empty:hidden">
          {message ? t(message) : dirty ? t('attUnsaved') : ''}
        </p>
      </div>
    </>
  )
}

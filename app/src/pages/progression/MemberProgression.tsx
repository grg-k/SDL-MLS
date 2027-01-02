import { useCallback, useEffect, useState } from 'react'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { loadEntries, type Entry } from '../../data/catalogs'
import { loadProgress, setAward } from '../../data/progression'
import { dateLocale, useI18n } from '../../i18n/i18n'
import type { Branch } from '../../members/branches'
import type { Member } from '../../members/model'
import { PROGRESS_CATALOGS, visibleEntries, type Progress, type ProgressCatalog, type ProgressStatus } from '../../progression/model'
import { field } from '../AuthScreen'
import { card } from '../Page'
import { PROGRESS_KEYS, progressChip } from './labels'
import { Loading } from '../../layout/States'
import { ask } from '../../layout/Confirm'

type Loaded = Record<ProgressCatalog, Entry[]> & { progress: Progress }

/** One member's milestones and badges, editable by those who lead the unit. */
export function MemberProgression({ member, branch, editable }: { member: Member; branch: Branch | undefined; editable: boolean }) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [milestones, badges, progress] = await Promise.all([loadEntries('milestones'), loadEntries('badges'), loadProgress(member.id)])
      setData({ milestones, badges, progress })
    } catch {
      setFailed(true)
    }
  }, [member.id])
  useEffect(() => void reload(), [reload])

  if (session.status !== 'active') return null

  const save = async (catalog: ProgressCatalog, entryId: string, status: ProgressStatus | '', awardDate: string | null) => {
    setBusy(true)
    setFailed(false)
    try {
      await setAward(session.identity.uid, member, catalog, entryId, status ? { status, awardDate } : null)
      await reload()
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }

  return (
    <section className={card}>
      <h2 className="mb-2 text-base font-bold">{t('prgTitle')}</h2>
      <p role="alert" className="font-semibold text-negative empty:hidden">
        {failed && t('genericError')}
      </p>
      {!data ? (
        !failed && <Loading />
      ) : (
        PROGRESS_CATALOGS.map((catalog) => (
          <div key={catalog} className="mt-3">
            <h3 className="font-semibold text-muted">{t(catalog === 'milestones' ? 'prgMilestones' : 'prgBadges')}</h3>
            <ul>
              {visibleEntries(data[catalog], data.progress[catalog], branch).map((entry) => {
                const award = data.progress[catalog][entry.id]
                const label = entry.label[language]
                return (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
                    <span className="font-semibold">{label}</span>
                    {editable ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={label}
                          className={field}
                          disabled={busy}
                          value={award?.status ?? ''}
                          onChange={async (e) => {
                            const status = e.target.value as ProgressStatus | ''
                            if (!status && award?.status === 'awarded' && !(await ask(t('prgConfirmRemove'), { danger: true }))) return
                            void save(catalog, entry.id, status, status === 'awarded' ? today() : null)
                          }}
                        >
                          <option value="">{t('prgNotStarted')}</option>
                          <option value="inProgress">{t('prgInProgress')}</option>
                          <option value="awarded">{t('prgAwarded')}</option>
                        </select>
                        {award?.status === 'awarded' && (
                          <input
                            type="date"
                            aria-label={`${t('prgDate')} : ${label}`}
                            className={field}
                            disabled={busy}
                            max={today()}
                            value={award.awardDate ?? ''}
                            onChange={(e) => e.target.value && e.target.value <= today() && void save(catalog, entry.id, 'awarded', e.target.value)}
                          />
                        )}
                      </span>
                    ) : award ? (
                      <span className={progressChip(award.status)}>
                        {t(PROGRESS_KEYS[award.status])}
                        {award.awardDate && ` · ${new Date(`${award.awardDate}T12:00:00`).toLocaleDateString(dateLocale(language))}`}
                      </span>
                    ) : (
                      <span className="text-muted">{t('prgNotStarted')}</span>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}

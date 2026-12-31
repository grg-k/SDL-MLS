import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { memberEntries, periodStart, rate, tally, type Sheet } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { loadSheets } from '../../data/attendance'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { percent, STATUS_KEYS } from './labels'

/** One member's finished sheets this scout year, among those the viewer may read. */
export function MemberAttendance({ memberId }: { memberId: string }) {
  const { session } = useAuth()
  const { language, t } = useI18n()
  const [sheets, setSheets] = useState<Sheet[] | null>(null)

  useEffect(() => {
    if (session.status !== 'active') return
    loadSheets(session, periodStart('year')).then(setSheets, () => setSheets([]))
  }, [session])

  if (!sheets) return null
  const history = memberEntries(sheets, memberId)

  return (
    <section className="mb-4 rounded-2xl border border-line bg-white p-5 text-sm">
      <h2 className="mb-2 text-base font-bold">{t('attHistory')}</h2>
      <p className="font-semibold">
        {t('attRate')} : {percent(rate(tally(history.map((h) => h.entry))))}
      </p>
      {history.length === 0 ? (
        <p className="text-muted">{t('attNone')}</p>
      ) : (
        <ul className="mt-2 max-h-72 overflow-y-auto">
          {history.map(({ sheet, entry }) => (
            <li key={sheet.id} className="border-t border-line">
              <Link to={`/attendance/${sheet.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <span>
                  {new Date(`${sheet.date}T12:00:00`).toLocaleDateString(dateLocale(language))} · {sheet.title}
                </span>
                <span className="font-semibold">{t(STATUS_KEYS[entry.status])}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

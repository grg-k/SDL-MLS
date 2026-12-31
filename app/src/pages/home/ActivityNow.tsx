import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { findType, isDriveUrl, progress, SECTION_KEYS, statusOf, type ActivityType } from '../../activities/model'
import type { ProgrammeEntry } from '../../activities/plan'
import { useCatalog, useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import { usePicture } from '../../data/pictures'
import { left, sessionState } from '../../home/logic'
import { useI18n } from '../../i18n/i18n'
import { Icon } from '../../layout/Icon'
import { Cover } from '../events/Cover'
import { preparesActivity, ProgressBar, StatusChip, visibleSections, type Active } from '../events/shared'
import { useList } from '../events/useRecords'
import { fill, useQuantity } from '../inventory/format'
import { useDay } from '../inventory/LoanPanel'
import { MEAL_KEYS, useNextMeal, useProgramme } from './useProgramme'

/** The unit's photograph, else the cover of the type of activity, else a plain brand band. */
function Picture({ activity, type, className }: { activity: Activity; type: ActivityType; className: string }) {
  const { home } = useConfig()
  const photo = usePicture((activity.unitId && home.unitPhotos[activity.unitId]) || undefined)
  return (
    <div className={`relative overflow-hidden bg-primary-dark ${className}`}>
      <Icon name="flag" className="absolute top-1/2 right-5 size-20 -translate-y-1/2 text-white/15" />
      {photo ? <img src={photo} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <Cover cover={type.cover} className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  )
}

function useWhen() {
  const day = useDay()
  const { t } = useI18n()
  return (a: Activity) =>
    [
      a.fromDate === a.toDate ? day(a.fromDate) : fill(t('invPeriod'), { from: day(a.fromDate), to: day(a.toDate) }),
      a.startTime && `${a.startTime}–${a.endTime}`,
      a.place,
    ]
      .filter(Boolean)
      .join(' · ')
}

/** The next important activity and how ready it is. */
export function NextActivity({ session, activity }: { session: Active; activity: Activity }) {
  const { language, t } = useI18n()
  const { features } = useConfig()
  const type = findType(useTypes(), activity.typeId)
  const when = useWhen()
  const sections = visibleSections(session, activity, features.inventory).filter((s) => s !== 'bilan')
  const missing = sections.filter((s) => !activity.ready.includes(s))

  return (
    <article className="overflow-hidden rounded-xl border border-line bg-white">
      <Picture activity={activity} type={type} className="h-20 sm:h-48" />
      <div className="p-4 text-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold tracking-wider text-positive uppercase">{type.label[language]}</p>
          <StatusChip status={statusOf(activity, today())} />
        </div>
        <h3 className="mt-1 text-2xl font-bold">
          {activity.title}
        </h3>
        <p className="text-muted">{when(activity)}</p>
        {activity.leads && (
          <p className="text-muted">
            {t('wsLeads')} : {activity.leads}
          </p>
        )}
        {sections.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <ProgressBar {...progress(activity)} />
            <span className="font-semibold">{left(activity) ? fill(t('homeToPrepare'), { n: String(left(activity)) }) : t('homeReady')}</span>
          </div>
        )}
        {missing.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {missing.map((s) => (
              <li key={s}>
                <Link to={`/events/${activity.id}?tab=${s}`} className="inline-flex min-h-11 items-center rounded-lg border border-line px-3 font-semibold hover:border-primary hover:bg-primary-soft">
                  {t(SECTION_KEYS[s])}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link to={`/events/${activity.id}`} className="btn-primary">
            {t('open')}
          </Link>
          {isDriveUrl(activity.driveUrl) && (
            <a href={activity.driveUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary">
              <Icon name="external" />
              {t('wsOpenDrive')}
            </a>
          )}
        </div>
      </div>
    </article>
  )
}

/** The activity happening now: where the programme stands and what to open next. */
export function OngoingActivity({ session, activity, choices, time, onChoose }: {
  session: Active
  activity: Activity
  choices: Activity[]
  time: string
  onChoose: (id: string) => void
}) {
  const { t } = useI18n()
  const { features, home } = useConfig()
  const type = findType(useTypes(), activity.typeId)
  const quantity = useQuantity()
  const extra = useCatalog('mealTypes')
  const day = useDay()
  const programme = useProgramme(activity, time)
  const meal = useNextMeal(activity, programme.day, time)
  const documents = (useList(activity.id, 'documents').list ?? []).filter((d) => isDriveUrl(d.url))
  const sections = visibleSections(session, activity, features.inventory)
  const prepares = preparesActivity(session, activity)
  const has = (s: (typeof sections)[number]) => sections.includes(s)
  const { current, next, sessions, total } = programme
  const laterDay = next && next.day > programme.day

  const slot = (heading: string, e: ProgrammeEntry, strong: boolean) => (
    <div className={`rounded-lg p-3 ${strong ? 'bg-primary-soft' : 'border border-line'}`}>
      <p className={`text-xs font-bold tracking-wider uppercase ${strong ? 'text-primary' : 'text-muted'}`}>{heading}</p>
      <h4 className={strong ? 'text-lg font-bold' : 'font-bold'}>{e.title}</h4>
      <p className="text-muted">
        {[e.day > programme.day && fill(t('fieldDay'), { day: String(e.day + 1), total: String(total) }), `${e.start}–${e.end}`, e.place, e.leads].filter(Boolean).join(' · ')}
      </p>
      {e.equipment.length > 0 && <p className="mt-1">{e.equipment.map((n) => `${n.what} × ${quantity(n.quantity, 'piece')}`).join(', ')}</p>}
      <Link to={`/events/${activity.id}?tab=programme`} className="text-link">
        {t('open')}
        <Icon name="right" className="size-4" />
      </Link>
    </div>
  )

  return (
    <article className="overflow-hidden rounded-xl border border-line bg-white text-sm">
      <div className="relative">
        <Picture activity={activity} type={type} className="h-28 sm:h-52" />
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/35 to-transparent p-4 text-white sm:p-5">
          <span className="chip w-fit bg-accent text-on-accent">{t('homeNow')}</span>
          <h3 className="mt-1 text-2xl font-bold sm:text-3xl">{activity.title}</h3>
          <p>
            {[
              total > 1 && fill(t('fieldDay'), { day: String(programme.day + 1), total: String(total) }),
              day(today()),
              activity.place,
              activity.leads && `${t('wsLeads')} : ${activity.leads}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {choices.length > 1 && (
          <label className="block font-semibold">
            {t('fieldChoose')}
            <select className="field" value={activity.id} onChange={(e) => onChoose(e.target.value)}>
              {choices.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
        )}

        {has('programme') && programme.loaded && (
          <>
            {!current && (
              <p className="font-semibold">
                {t('homeNoSession')} <span className="font-normal text-muted">{t(next ? 'homeNoMoreToday' : 'homeNoSessionHelp')}</span>
              </p>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              {current && slot(t('fieldNow'), current, true)}
              {next && slot(laterDay || !current ? t('homeNextSession') : t('fieldNext'), next, !current)}
            </div>
            {!next && (
              <Link to={`/events/${activity.id}?tab=programme`} className="btn-secondary">
                {t(prepares ? 'homeEditProgramme' : 'homeViewProgramme')}
              </Link>
            )}
          </>
        )}
        {programme.failed && <p role="alert" className="font-semibold text-negative">{t('genericError')}</p>}

        <div className="flex flex-wrap gap-2">
          {home.fieldMode.enabled && (
            <Link to="/dashboard?field=1" className="btn-primary">
              {t('fieldOpen')}
            </Link>
          )}
          {features.attendance && (
            <Link to={`/events/${activity.id}?tab=participants`} className="btn-secondary">
              <Icon name="check" />
              {t('homeAddAttendance')}
            </Link>
          )}
          {has('materials') && (
            <Link to={`/events/${activity.id}?tab=materials`} className="btn-secondary">
              {t('actMaterials')}
            </Link>
          )}
          <Link to={`/events/${activity.id}`} className="btn-secondary">
            {t('open')}
          </Link>
        </div>

        {has('programme') && sessions.length > 0 && (
          <div>
            <h4 className="mb-1 font-bold">{t('fieldToday')}</h4>
            <ol className="relative ml-2 border-l-2 border-line">
              {sessions.map((e) => {
                const state = sessionState(e, time)
                const now = e === current
                return (
                  <li key={e.id} className="relative py-1.5 pl-4">
                    <span
                      className={`absolute top-3 -left-[7px] size-3 rounded-full border-2 ${now ? 'border-primary bg-primary' : state === 'done' ? 'border-positive bg-positive' : 'border-line bg-white'}`}
                      aria-hidden="true"
                    />
                    <span className={state === 'done' || state === 'skipped' ? 'text-muted' : now ? 'font-bold' : ''}>
                      <span className="mr-3 tabular-nums">{e.start}</span>
                      {e.title}
                    </span>
                    {state === 'unconfirmed' && <span className="chip ml-2 bg-accent-soft">{t('fieldUnconfirmed')}</span>}
                  </li>
                )
              })}
            </ol>
          </div>
        )}

        {(meal && home.fieldMode.menu && has('menu')) || documents.length > 0 || isDriveUrl(activity.driveUrl) ? (
          <div className="flex flex-wrap items-start justify-between gap-4 border-t border-line pt-3">
            {meal && home.fieldMode.menu && has('menu') && (
              <Row title={t('homeNextMeal')}>
                <Link to={`/events/${activity.id}?tab=menu`} className="text-link">
                  {MEAL_KEYS[meal.mealType] ? t(MEAL_KEYS[meal.mealType]!) : extra.label(meal.mealType)} · {meal.dish}
                </Link>
              </Row>
            )}
            {(documents.length > 0 || isDriveUrl(activity.driveUrl)) && (
              <Row title={t('wsDocuments')}>
                <span className="flex flex-wrap gap-x-4">
                  {documents.slice(0, 4).map((d) => (
                    <a key={d.id} href={d.url} target="_blank" rel="noopener noreferrer" className="text-link">
                      {d.title}
                      <Icon name="external" className="size-4" />
                    </a>
                  ))}
                  {isDriveUrl(activity.driveUrl) && (
                    <a href={activity.driveUrl} target="_blank" rel="noopener noreferrer" className="text-link">
                      {t('wsOpenDrive')}
                      <Icon name="external" className="size-4" />
                    </a>
                  )}
                </span>
              </Row>
            )}
          </div>
        ) : null}
      </div>
    </article>
  )
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-bold tracking-wider text-muted uppercase">{title}</h4>
      {children}
    </div>
  )
}

import { isManager } from '../../auth/model'
import { BackLink } from '../../layout/BackLink'
import { useEffect, useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { findType, isDriveUrl, isLive, progress, SECTION_KEYS, statusOf, type Section } from '../../activities/model'
import { useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { useConfig } from '../../config/config'
import { watchActivity, type Activity } from '../../data/activities'
import { loadOrg } from '../../data/org'
import { remember } from '../../home/recent'
import { useI18n } from '../../i18n/i18n'
import type { Org } from '../../members/model'
import { fill } from '../inventory/format'
import { useDay } from '../inventory/LoanPanel'
import { PageTitle, usePageTitle } from '../Page'
import { Bilan } from './Bilan'
import { Budget } from './Budget'
import { Cover } from './Cover'
import { Menu } from './Menu'
import { Programme } from './Programme'
import { SaveTemplate, Source } from './Reuse'
import { Tasks } from './Tasks'
import { Documents } from './Documents'
import { Materials } from './Materials'
import { Overview } from './Overview'
import { Participants } from './Participants'
import { ProgressBar, StatusChip, visibleSections, type Active } from './shared'
import { Loading } from '../../layout/States'

function Header({ session, activity }: { session: Active; activity: Activity }) {
  const { language, t } = useI18n()
  const day = useDay()
  const type = findType(useTypes(), activity.typeId)
  const [org, setOrg] = useState<Org>({ units: [], subUnits: [] })
  usePageTitle(activity.title)
  useEffect(() => void loadOrg(session).then(setOrg, () => {}), [session])
  const unit = activity.unitId
    ? [org.units.find((u) => u.id === activity.unitId)?.name, org.subUnits.find((s) => s.id === activity.subUnitId)?.name].filter(Boolean).join(' · ')
    : t('wholeGroup')

  return (
    <header className="mb-4 overflow-hidden rounded-xl border border-line bg-white">
      <Cover cover={type.cover} className="h-40 w-full object-cover sm:h-52 print:hidden" />
      <div className="p-4 sm:p-5">
      <p className="text-xs font-bold tracking-wide text-positive uppercase">{type.label[language]}</p>
      <h1 className="text-2xl font-bold sm:text-3xl">{activity.title}</h1>
      <p className="text-sm text-muted">
        {[activity.fromDate === activity.toDate ? day(activity.fromDate) : fill(t('invPeriod'), { from: day(activity.fromDate), to: day(activity.toDate) }), activity.place, unit]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <StatusChip status={statusOf(activity, today())} />
        {isLive(activity.state) && <ProgressBar {...progress(activity)} />}
        {isDriveUrl(activity.driveUrl) && (
          <a href={activity.driveUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
            {t('wsOpenDrive')}
          </a>
        )}
      </div>
      </div>
    </header>
  )
}

/** Everything about one activity, in one place. */
export function Workspace() {
  const types = useTypes()
  const { eventId = '' } = useParams()
  const { session } = useAuth()
  const { features } = useConfig()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const [activity, setActivity] = useState<Activity | null | undefined>(undefined)

  useEffect(() => {
    setActivity(undefined)
    return watchActivity(eventId, setActivity, () => setActivity(null))
  }, [eventId])

  const uid = session.status === 'active' ? session.identity.uid : ''
  const openTab = params.get('tab') ?? ''
  useEffect(() => {
    if (uid && activity) remember(uid, { id: activity.id, title: activity.title, tab: openTab })
  }, [uid, activity?.id, activity?.title, openTab])

  if (session.status !== 'active') return null
  if (activity === null) return <PageTitle title={t('pageNotFound')} />
  if (!activity) return <Loading />

  // A réunion has its own, simpler file.
  if (findType(types, activity.typeId).category === 'meetings') return <Navigate to={`/meetings/${activity.id}`} replace />

  const tabs: ('overview' | Section)[] = ['overview', ...visibleSections(session, activity, features.inventory)]
  const tab = tabs.find((x) => x === params.get('tab')) ?? 'overview'
  const open = (next: string) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true })

  return (
    <>
      <BackLink to="/events" className="print:hidden">
        ← {t('invBack')}
      </BackLink>
      <Header session={session} activity={activity} />
      <nav aria-label={t('wsSections')} className="tabs mb-4 lg:flex-wrap print:hidden">
        {tabs.map((x) => (
          <button
            key={x}
            type="button"
            aria-current={tab === x ? 'page' : undefined}
            className={`tab ${tab === x ? 'tab-on' : ''}`}
            onClick={() => open(x)}
          >
            {t(SECTION_KEYS[x])}
          </button>
        ))}
      </nav>
      {tab === 'overview' && (
        <>
          <Overview session={session} activity={activity} />
          <Source activity={activity} />
          {isManager(session) && <SaveTemplate session={session} activity={activity} />}
        </>
      )}
      {tab === 'programme' && <Programme session={session} activity={activity} />}
      {tab === 'budget' && <Budget session={session} activity={activity} />}
      {tab === 'menu' && <Menu session={session} activity={activity} />}
      {tab === 'tasks' && <Tasks session={session} activity={activity} />}
      {tab === 'bilan' && <Bilan session={session} activity={activity} />}
      {tab === 'materials' && <Materials session={session} activity={activity} />}
      {tab === 'participants' && <Participants session={session} activity={activity} />}
      {tab === 'documents' && <Documents session={session} activity={activity} />}
    </>
  )
}

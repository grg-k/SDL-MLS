import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/context'
import { isManager, isOwnerOnly, isUnitChief, leadsUnits } from './auth/model'
import { isModuleEnabled, useConfigStore } from './config/config'
import type { ModuleId } from './config/schema'
import type { MessageKey } from './i18n/fr'
import { useI18n } from './i18n/i18n'
import type { IconName } from './layout/Icon'
import { OverviewProvider } from './layout/Overview'
import { Shell, type NavEntry, type NavGroup } from './layout/Shell'
import { Splash } from './layout/Splash'
import { ErrorBoundary, OfflineNotice } from './layout/Status'
import { Toaster } from './layout/toast'
import { AccessStatus } from './pages/AccessStatus'
import { Soon } from './pages/Soon'
import { Account } from './pages/Account'
import { Home } from './pages/home/Home'
import { Login } from './pages/Login'
import { PageTitle } from './pages/Page'
import { applyTheme } from './theme/applyTheme'

// Each module is downloaded when first opened.
const Group = lazy(() => import('./pages/group/Group').then((m) => ({ default: m.Group })))
const MemberProfile = lazy(() => import('./pages/members/MemberProfile').then((m) => ({ default: m.MemberProfile })))
const Members = lazy(() => import('./pages/members/Members').then((m) => ({ default: m.Members })))
const Attendance = lazy(() => import('./pages/attendance/Attendance').then((m) => ({ default: m.Attendance })))
const AttendanceSheet = lazy(() => import('./pages/attendance/AttendanceSheet').then((m) => ({ default: m.AttendanceSheet })))
const Meetings = lazy(() => import('./pages/meetings/Meetings').then((m) => ({ default: m.Meetings })))
const Meeting = lazy(() => import('./pages/meetings/Meeting').then((m) => ({ default: m.Meeting })))
const Inventory = lazy(() => import('./pages/inventory/Inventory').then((m) => ({ default: m.Inventory })))
const Workspace = lazy(() => import('./pages/events/Workspace').then((m) => ({ default: m.Workspace })))
const Activities = lazy(() => import('./pages/events/Activities').then((m) => ({ default: m.Activities })))
const History = lazy(() => import('./pages/inventory/History').then((m) => ({ default: m.History })))
const Verify = lazy(() => import('./pages/inventory/Verify').then((m) => ({ default: m.Verify })))
const ItemDetail = lazy(() => import('./pages/inventory/ItemDetail').then((m) => ({ default: m.ItemDetail })))
const Progression = lazy(() => import('./pages/progression/Progression').then((m) => ({ default: m.Progression })))
const CalendarPage = lazy(() => import('./pages/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage })))
const Announcements = lazy(() => import('./pages/Announcements').then((m) => ({ default: m.Announcements })))
const AdminArea = lazy(() => import('./pages/AdminArea'))

const ICONS: Record<ModuleId, IconName> = {
  dashboard: 'home', events: 'flag', calendar: 'calendar', members: 'users', attendance: 'check', progression: 'star', inventory: 'box', group: 'settings',
}

/**
 * The menu by category. Categories and their lines keep the order chosen in /admin: a category
 * comes where its first module does.
 */
function menu(modules: ModuleId[], { label, t, manager, leader, accounts }: { label: (id: ModuleId) => string; t: (key: MessageKey) => string; manager: boolean; leader: boolean; accounts: boolean }): NavGroup[] {
  const line = (id: ModuleId): NavEntry => ({ to: `/${id}`, label: label(id), icon: ICONS[id] })
  const pick = (ids: ModuleId[]) => modules.filter((id) => ids.includes(id)).map(line)
  const inventory: NavEntry[] = modules.includes('inventory')
    ? [
        { to: '/inventory', label: t('navStock'), icon: 'box' },
        // CP / Sizainiers see the stock only, as on the page itself.
        ...(leader
          ? ([
              { to: '/inventory?tab=borrow', label: t('navBorrow'), icon: 'external' },
              { to: '/inventory/history', label: t('invHistory'), icon: 'clock' },
              { to: '/inventory/verify', label: t('invVerify'), icon: 'clipboard' },
            ] satisfies NavEntry[])
          : []),
      ]
    : []
  // The Chef de Groupe reaches members through their Unité; a unit's chiefs go straight to their own.
  const units: NavEntry[] = manager && modules.includes('group') ? [{ to: '/group', label: t('units'), icon: 'grid' }] : []
  const group: NavEntry[] = [
    ...(accounts && modules.includes('group') ? [{ to: '/group?tab=accounts', label: t('manageAccess'), icon: 'user' } satisfies NavEntry] : []),
    { to: '/library', label: t('navLibrary'), icon: 'book' },
    { to: '/announcements', label: t('annTitle'), icon: 'megaphone' },
  ]
  const at = (ids: ModuleId[]) => {
    const found = modules.findIndex((id) => ids.includes(id))
    return found < 0 ? modules.length : found
  }
  const meetings: NavEntry[] = modules.includes('events') ? [{ to: '/meetings', label: t('navMeetings'), icon: 'clipboard' }] : []
  const main: ModuleId[] = ['dashboard', 'attendance', 'events']
  const people: ModuleId[] = units.length ? ['progression'] : ['members', 'progression']
  const treasury: NavEntry[] = leader ? [{ to: '/treasury', label: t('navTreasury'), icon: 'wallet' }] : []
  return [
    { at: at(main), title: t('navMain'), items: [...pick(['dashboard']), ...meetings, ...pick(['attendance', 'events']), ...treasury] },
    { at: at(['members', 'progression']), title: manager ? t('navPeople') : label('members'), items: [...units, ...pick(people)] },
    { at: at(['calendar']), title: t('navPlanning'), items: pick(['calendar']) },
    { at: at(['inventory']), title: label('inventory'), items: inventory },
    { at: at(['group']), title: t('navMore'), items: group },
  ]
    .filter((g) => g.items.length > 0)
    .sort((a, b) => a.at - b.at)
}

const DETAIL_ROUTES: { module: ModuleId; path: string }[] = [
  { module: 'members', path: 'members/:memberId' },
  { module: 'attendance', path: 'attendance/:sessionId' },
  { module: 'inventory', path: 'inventory/:itemId' },
  { module: 'events', path: 'events/:eventId' },
]

export function App() {
  const { config, previewing, setPreview } = useConfigStore()
  const { language, t } = useI18n()

  useEffect(() => applyTheme(config), [config])
  // Before any screen adds its own name in front.
  useLayoutEffect(() => {
    document.title = config.brand.siteName[language]
  }, [config, language])

  const { session } = useAuth()
  const { pathname } = useLocation()

  if (session.status === 'loading') return <Splash />
  if (session.status === 'signedOut') {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }
  if (session.status !== 'active') return <AccessStatus status={session.status} />

  // What is shown here is convenience only; firestore.rules decide what can be read or written.
  // The platform owner runs the site and its accounts, and sees none of the group's records.
  if (isOwnerOnly(session)) {
    return (
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<Splash />}>
          <OfflineNotice />
          <Toaster />
          <Routes>
            <Route path="/admin/*" element={<AdminArea />} />
            <Route path="/account" element={<AdminArea account />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    )
  }
  const manager = isManager(session)
  const { order, labels, hiddenFor } = config.navigation
  const modules = order.filter((id) => isModuleEnabled(config, id) && (id !== 'group' || manager || leadsUnits(session)))
  // Menu visibility only: it never changes what the rules allow.
  const role = session.access?.enabled && !session.isOwner ? session.access.role : null
  const visible = modules.filter((id) => !role || !(hiddenFor as Partial<Record<ModuleId, string[]>>)[id]?.includes(role))
  const leader = manager || leadsUnits(session)
  // A CP / Sizainier only ever sees their own patrol's members.
  const label = (id: ModuleId) => (id === 'members' && role === 'subUnitLeader' ? t('navMyPatrol') : labels[id][language])
  const groups = menu(visible, {
    label,
    t,
    manager,
    leader,
    accounts: manager || isUnitChief(session),
  })

  return (
    <ErrorBoundary resetKey={pathname}>
    <Suspense fallback={<Splash />}>
      <OfflineNotice />
      <Toaster />
      {previewing && (
        <div role="status" className="flex flex-wrap items-center justify-center gap-3 bg-accent px-4 py-2 text-sm font-semibold text-on-accent">
          {t('cfgPreviewing')}
          <button type="button" className="min-h-11 rounded-lg bg-white px-3 text-ink" onClick={() => setPreview(null)}>
            {t('cfgExitPreview')}
          </button>
        </div>
      )}
      <Routes>
        <Route path="/login" element={<Login />} />
        {session.isOwner && <Route path="/admin/*" element={<AdminArea />} />}
        <Route
          element={
            <OverviewProvider session={session}>
              <Shell
                heading={t('mainMenu')}
                groups={groups}
                footerLink={session.isOwner ? { to: '/admin', label: t('platformAdmin') } : undefined}
              />
            </OverviewProvider>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          {modules.map((id) => (
            <Route
              key={id}
              path={id}
              element={
                id === 'dashboard' ? (
                  <Home title={labels[id][language]} />
                ) : id === 'calendar' ? (
                  <CalendarPage title={labels[id][language]} />
                ) : id === 'group' ? (
                  <Group title={t('units')} />
                ) : id === 'attendance' ? (
                  <Attendance title={labels[id][language]} />
                ) : id === 'inventory' ? (
                  <Inventory title={labels[id][language]} />
                ) : id === 'events' ? (
                  <Activities title={labels[id][language]} />
                ) : id === 'members' ? (
                  <Members title={label(id)} />
                ) : (
                  <Progression title={labels[id][language]} />
                )
              }
            />
          ))}
          {leader && <Route path="treasury" element={<Soon title={t('navTreasury')} body={t('soonTreasury')} />} />}
          {isModuleEnabled(config, 'events') && <Route path="meetings" element={<Meetings title={t('navMeetings')} />} />}
          {isModuleEnabled(config, 'events') && <Route path="meetings/:eventId" element={<Meeting />} />}
          <Route path="library" element={<Soon title={t('navLibrary')} body={t('soonLibrary')} />} />
          {isModuleEnabled(config, 'inventory') && <Route path="inventory/history" element={<History />} />}
          {isModuleEnabled(config, 'inventory') && <Route path="inventory/verify" element={<Verify />} />}
          {DETAIL_ROUTES.filter((r) => isModuleEnabled(config, r.module)).map((r) => (
            <Route
              key={r.path}
              path={r.path}
              element={
                r.module === 'members' ? (
                  <MemberProfile />
                ) : r.module === 'attendance' ? (
                  <AttendanceSheet />
                ) : r.module === 'inventory' ? (
                  <ItemDetail />
                ) : (
                  <Workspace />
                )
              }
            />
          ))}
          <Route path="announcements" element={<Announcements />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<PageTitle title={t('pageNotFound')} />} />
        </Route>
      </Routes>
    </Suspense>
    </ErrorBoundary>
  )
}

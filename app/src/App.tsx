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
import { Loading } from './layout/States'
import { ErrorBoundary, OfflineNotice } from './layout/Status'
import { Toaster } from './layout/toast'
import { AccessStatus } from './pages/AccessStatus'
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
  const group: NavEntry[] = [
    ...(modules.includes('group')
      ? ([
          { to: '/group', label: t('units'), icon: 'grid' },
          ...(accounts ? [{ to: '/group?tab=accounts', label: t('manageAccess'), icon: 'user' } satisfies NavEntry] : []),
        ] satisfies NavEntry[])
      : []),
    { to: '/announcements', label: t('annTitle'), icon: 'megaphone' },
  ]
  const at = (ids: ModuleId[]) => {
    const found = modules.findIndex((id) => ids.includes(id))
    return found < 0 ? modules.length : found
  }
  const main: ModuleId[] = ['dashboard', 'events', 'calendar']
  const people: ModuleId[] = ['members', 'attendance', 'progression']
  return [
    { at: at(main), title: t('navMain'), items: pick(main) },
    { at: at(people), title: label('members'), items: pick(people) },
    { at: at(['inventory']), title: label('inventory'), items: inventory },
    { at: at(['group']), title: manager ? label('group') : t('navGroup'), items: group },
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

  if (session.status === 'loading') return <div className="p-6"><Loading /></div>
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
        <Suspense fallback={<div className="p-6"><Loading /></div>}>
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
  const groups = menu(visible, {
    label: (id) => labels[id][language],
    t,
    manager,
    leader: manager || leadsUnits(session),
    accounts: manager || isUnitChief(session),
  })
  const bar = (['dashboard', 'events', 'calendar'] as const)
    .filter((id) => visible.includes(id))
    .map((id) => ({ to: `/${id}`, label: labels[id][language], icon: ICONS[id] }))

  return (
    <ErrorBoundary resetKey={pathname}>
    <Suspense fallback={<div className="p-6"><Loading /></div>}>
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
                bar={bar}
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
                  <Group title={labels[id][language]} />
                ) : id === 'attendance' ? (
                  <Attendance title={labels[id][language]} />
                ) : id === 'inventory' ? (
                  <Inventory title={labels[id][language]} />
                ) : id === 'events' ? (
                  <Activities title={labels[id][language]} />
                ) : id === 'members' ? (
                  <Members title={labels[id][language]} />
                ) : (
                  <Progression title={labels[id][language]} />
                )
              }
            />
          ))}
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

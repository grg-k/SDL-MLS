import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import type { MessageKey } from '../i18n/fr'
import { useI18n } from '../i18n/i18n'
import { Shell } from '../layout/Shell'
import { useAuth } from '../auth/context'
import { isOwnerOnly } from '../auth/model'
import { AccessManager } from './AccessManager'
import { Account } from './Account'
import { ActivityTypes } from './admin/ActivityTypes'
import { Appearance } from './admin/Appearance'
import { Content } from './admin/Content'
import { Data } from './admin/Data'
import { HomeSettings } from './admin/HomeSettings'
import { DraftProvider } from './admin/draft'
import { Media } from './admin/Media'
import { Navigation } from './admin/Navigation'
import { Releases } from './admin/Releases'
import { PageTitle } from './Page'

const SECTIONS: { path: string; key: MessageKey }[] = [
  { path: 'access', key: 'adminAccess' },
  { path: 'activities', key: 'adminActivities' },
  { path: 'data', key: 'adminData' },
  { path: 'home', key: 'adminHome' },
  { path: 'appearance', key: 'adminAppearance' },
  { path: 'navigation', key: 'adminNavigation' },
  { path: 'media', key: 'adminMedia' },
  { path: 'content', key: 'adminContent' },
  { path: 'releases', key: 'adminReleases' },
]

/** `account` shows the owner's own account page inside this area, for an owner with no group role. */
export default function AdminArea({ account = false }: { account?: boolean }) {
  const { t } = useI18n()
  const { session } = useAuth()
  const operations = session.status === 'active' && !isOwnerOnly(session)
  const entries = SECTIONS.map((s) => ({ to: `/admin/${s.path}`, label: t(s.key) }))

  const titled = (key: MessageKey, page: React.ReactNode) => (
    <>
      <PageTitle title={t(key)} />
      {page}
    </>
  )

  if (account) {
    return (
      <Routes>
        <Route element={<Shell heading={t('platformAdmin')} groups={[{ title: t('platformAdmin'), items: entries }]} />}>
          <Route path="*" element={<Account />} />
        </Route>
      </Routes>
    )
  }

  return (
    <Routes>
      <Route
        element={
          <Shell
            heading={t('platformAdmin')}
            groups={[{ title: t('platformAdmin'), items: entries }]}
            footerLink={operations ? { to: '/dashboard', label: `← ${t('backToOperations')}` } : undefined}
          />
        }
      >
        <Route index element={<Navigate to="/admin/access" replace />} />
        <Route path="access" element={<AccessManager />} />
        <Route path="activities" element={titled('adminActivities', <ActivityTypes />)} />
        <Route path="data" element={titled('adminData', <Data />)} />
        <Route path="releases" element={titled('adminReleases', <Releases />)} />
        {/* These pages share one draft, saved and published from the bar above them. */}
        <Route
          element={
            <DraftProvider>
              <Outlet />
            </DraftProvider>
          }
        >
          <Route path="home" element={titled('adminHome', <HomeSettings />)} />
          <Route path="appearance" element={titled('adminAppearance', <Appearance />)} />
          <Route path="navigation" element={titled('adminNavigation', <Navigation />)} />
          <Route path="media" element={titled('adminMedia', <Media />)} />
          <Route path="content" element={titled('adminContent', <Content />)} />
        </Route>
        <Route path="*" element={<PageTitle title={t('pageNotFound')} />} />
      </Route>
    </Routes>
  )
}

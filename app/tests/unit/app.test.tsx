import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/App'
import { AuthContext, type AuthValue } from '../../src/auth/context'
import type { Session } from '../../src/auth/model'
import { ConfigProvider, defaultConfig } from '../../src/config/config'
import type { SiteConfig } from '../../src/config/schema'
import { I18nProvider } from '../../src/i18n/i18n'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

vi.mock('../../src/data/avatars', () => ({ useAvatar: () => '', saveAvatar: async () => {}, removeAvatar: async () => {} }))
vi.mock('../../src/data/members', () => ({ loadMembers: async () => [], countActiveMembers: async () => 0 }))
vi.mock('../../src/data/activities', () => ({ watchActivities: () => () => {} }))
vi.mock('../../src/data/attendance', () => ({ loadSheets: async () => [] }))
vi.mock('../../src/data/announcements', () => ({ watchAnnouncements: () => () => {}, inOrder: (l: unknown) => l, isCurrent: () => true }))
vi.mock('../../src/data/calendar', () => ({ watchEvents: () => () => {} }))
vi.mock('../../src/data/inventory', () => ({ loadUnitNames: async () => [], watchItems: () => () => {}, watchNeeds: () => () => {}, watchLoans: () => () => {}, manages: () => false }))
vi.mock('../../src/data/children', () => ({ loadMyTasks: async () => [], publishMe: async () => {}, loadRecords: async () => [], loadTypes: async () => [] }))
vi.mock('firebase/firestore', async (original) => ({ ...(await original<object>()), getDoc: async () => ({ data: () => undefined }) }))
vi.mock('../../src/data/org', () => ({ loadOrg: async () => ({ units: [], subUnits: [] }) }))

const identity = { uid: 'u1', email: 'u1@example.test', emailVerified: true, provider: 'google.com' }
const scope = { unitIds: ['troupe'], subUnitIds: [] as string[] }
const owner: Session = { status: 'active', identity, access: null, isOwner: true }
const chief: Session = { status: 'active', identity, access: { role: 'groupLeader', unitIds: [], subUnitIds: [], enabled: true }, isOwner: false }
const cp: Session = { status: 'active', identity, access: { role: 'subUnitLeader', unitIds: ['troupe'], subUnitIds: ['lions'], enabled: true }, isOwner: false }
const unitLeader: Session = {
  status: 'active',
  identity,
  access: { role: 'unitLeader', ...scope, enabled: true },
  isOwner: false,
}

const nothing = async () => {}
const fakeAuth = (session: Session): AuthValue => ({
  session,
  signInWithGoogle: nothing,
  signIn: nothing,
  register: nothing,
  resetPassword: nothing,
  resendVerification: nothing,
  refresh: nothing,
  signOut: nothing,
})

const show = (path: string, config: SiteConfig = defaultConfig, session: Session = chief) =>
  render(
    <ConfigProvider value={config}>
      <I18nProvider>
        <AuthContext value={fakeAuth(session)}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </AuthContext>
      </I18nProvider>
    </ConfigProvider>,
  )

const heading = () => screen.getByRole('heading', { level: 1 }).textContent

describe('app shell', () => {
  it('starts in French and switches to English from the account page only', () => {
    show('/dashboard')
    expect(heading()).toContain('Accueil')
    expect(screen.queryByRole('button', { name: 'en' })).toBeNull()
    cleanup()
    show('/account')
    fireEvent.click(screen.getByRole('button', { name: 'en' }))
    expect(heading()).toBe('My account')
    expect(document.documentElement.lang).toBe('en')
  })

  it('follows navigation order and feature flags from config', () => {
    const config = structuredClone(defaultConfig)
    config.navigation.order.reverse()
    config.features.inventory = false
    show('/inventory', config)
    expect(heading()).toBe('Page introuvable')
    const links = screen.getAllByRole('link').map((a) => a.textContent)
    expect(links).not.toContain('Stock')
    expect(links.indexOf('Unités')).toBeLessThan(links.indexOf('Accueil'))
  })

  it.each([
    ['a platform owner who also leads the group', { ...chief, isOwner: true }, true],
    ['a unit leader', unitLeader, false],
  ] as const)('shows the administration link to %s: %s', (_who, session, shown) => {
    show('/dashboard', defaultConfig, session)
    expect(screen.queryByRole('link', { name: 'Administration technique' }) !== null).toBe(shown)
  })

  it('keeps a platform owner with no group role to the site and its accounts', async () => {
    show('/dashboard', defaultConfig, owner)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Comptes et accès')
    expect(screen.queryByRole('link', { name: 'Calendrier' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Retour/ })).toBeNull()
  })

  it('loads /admin as a separate area', async () => {
    show('/admin', defaultConfig, owner)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Comptes et accès')
  })

  it('applies wording and menu visibility from settings', () => {
    const config = structuredClone(defaultConfig)
    config.navigation.hiddenFor.inventory = ['unitLeader']
    config.text.fr.homeTodo = 'Rien ici'
    show('/dashboard', config, unitLeader)
    expect(screen.getAllByRole('link').map((a) => a.textContent)).not.toContain('Stock')
    expect(screen.getAllByText('Rien ici').length).toBeGreaterThan(0)
  })
})

describe('menu', () => {
  it('lists attendance and progression once, in the side menu', async () => {
    show('/attendance', defaultConfig, unitLeader)
    expect((await screen.findAllByRole('link', { name: 'Progression' })).length).toBe(1)
    expect(screen.queryByRole('navigation', { name: 'Troupe' })).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Navigation rapide' })).toBeNull()
  })

  it('keeps money and term objectives from a CP, and names their members page for them', async () => {
    show('/treasury', defaultConfig, cp)
    expect(heading()).toBe('Page introuvable')
    expect(screen.queryByRole('link', { name: 'Objectifs du trimestre' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Ma patrouille' })).toBeTruthy()
    cleanup()
    show('/treasury', defaultConfig, unitLeader)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Trésorerie')
  })
})

describe('units and members', () => {
  it('gives the Chef de Groupe the Unités, and a unit leader their members only', async () => {
    show('/dashboard', defaultConfig, chief)
    expect(screen.getByRole('link', { name: 'Unités' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Troupe' })).toBeNull()
    cleanup()
    show('/group', defaultConfig, unitLeader)
    expect(await screen.findByRole('heading', { level: 1, name: 'Troupe' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Unités' })).toBeNull()
  })
})

describe('access states', () => {
  it('sends signed-out visitors to the sign-in page', () => {
    show('/members', defaultConfig, { status: 'signedOut' })
    expect(screen.getByRole('button', { name: 'Se connecter' })).toBeTruthy()
  })

  it.each([
    ['pending', 'Compte en attente d’approbation'],
    ['disabled', 'Compte désactivé'],
    ['unverified', 'Vérifiez votre adresse e-mail'],
  ] as const)('shows nothing but the notice to a %s account', (status, title) => {
    show('/members', defaultConfig, { status, identity })
    expect(heading()).toBe(title)
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it.each(['/admin', '/admin/access'])('does not give a unit leader %s', (path) => {
    show(path, defaultConfig, unitLeader)
    expect(heading()).toBe('Page introuvable')
  })

  it('gives a CP no group management page', () => {
    show('/group', defaultConfig, cp)
    expect(heading()).toBe('Page introuvable')
  })
})

describe('moving around', () => {
  it('names the screen in the tab and moves the focus to it', async () => {
    render(
      <ConfigProvider>
        <I18nProvider>
          <AuthContext value={fakeAuth(unitLeader)}>
            <MemoryRouter initialEntries={['/dashboard']}>
              <App />
            </MemoryRouter>
          </AuthContext>
        </I18nProvider>
      </ConfigProvider>,
    )
    await screen.findByRole('heading', { level: 1, name: /Accueil/ })
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir le menu' }))
    fireEvent.click(screen.getByRole('link', { name: 'Mon compte' }))
    await screen.findByRole('heading', { level: 1, name: 'Mon compte' })
    expect(document.title).toBe('Mon compte · Groupe Mont La Salle')
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('content'))
  })
})

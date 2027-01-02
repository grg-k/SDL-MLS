import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/App'
import { today } from '../../src/attendance/model'
import { AuthContext, type AuthValue } from '../../src/auth/context'
import type { Session } from '../../src/auth/model'
import { ConfigProvider } from '../../src/config/config'
import { I18nProvider } from '../../src/i18n/i18n'

afterEach(cleanup)

const activity = {
  id: 'camp', title: 'Camp en cours', unitId: 'troupe', subUnitId: null, typeId: 'camp-patrouille', state: 'scheduled', archived: false,
  fromDate: today(), toDate: today(), startTime: '', endTime: '', place: 'Forêt', leads: 'Ursula', driveUrl: '', capacity: null, count: 0,
  sections: ['programme'], ready: [], lines: [],
}

vi.mock('../../src/data/avatars', () => ({ useAvatar: () => '', saveAvatar: async () => {}, removeAvatar: async () => {} }))
vi.mock('../../src/data/members', () => ({ loadMembers: async () => [], countActiveMembers: async () => 3 }))
const world = vi.hoisted(() => ({ quiet: false }))
vi.mock('../../src/data/activities', () => ({ watchActivities: (_: unknown, on: (l: unknown[]) => void) => (on(world.quiet ? [] : [activity]), () => {}) }))
vi.mock('../../src/data/attendance', () => ({ loadSheets: async () => [] }))
vi.mock('../../src/data/announcements', () => ({ watchAnnouncements: () => () => {}, inOrder: (l: unknown) => l, isCurrent: () => true }))
vi.mock('../../src/data/calendar', () => ({ watchEvents: (_: unknown, on: (l: unknown[]) => void) => (on([]), () => {}) }))
vi.mock('../../src/data/inventory', () => ({ loadUnitNames: async () => [], watchItems: () => () => {}, watchNeeds: () => () => {}, watchLoans: () => () => {}, manages: () => false }))
vi.mock('../../src/data/children', () => ({ loadMyTasks: async () => [], publishMe: async () => {}, loadRecords: async () => [], loadTypes: async () => [], saveRecord: async () => {} }))
vi.mock('../../src/pages/events/useRecords', () => ({ useList: () => ({ list: [], failed: false }) }))
vi.mock('firebase/firestore', async (original) => ({ ...(await original<object>()), getDoc: async () => ({ data: () => undefined }) }))
vi.mock('../../src/data/org', () => ({ loadOrg: async () => ({ units: [], subUnits: [] }) }))

const identity = { uid: 'u1', email: 'u1@example.test', emailVerified: true, provider: 'google.com' }
const unitLeader: Session = { status: 'active', identity, access: { role: 'unitLeader', unitIds: ['troupe'], subUnitIds: [], enabled: true }, isOwner: false }
const nothing = async () => {}
const auth: AuthValue = { session: unitLeader, signInWithGoogle: nothing, signIn: nothing, register: nothing, resetPassword: nothing, resendVerification: nothing, refresh: nothing, signOut: nothing }

const show = (path: string) =>
  render(
    <ConfigProvider>
      <I18nProvider>
        <AuthContext value={auth}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </AuthContext>
      </I18nProvider>
    </ConfigProvider>,
  )

describe('homepage during an activity', () => {
  it('keeps the homepage and promotes the running activity', async () => {
    show('/dashboard')
    expect(await screen.findByRole('heading', { level: 3, name: 'Camp en cours' })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Groupe Mont La Salle')
    expect(screen.getByRole('heading', { name: 'Calendrier partagé' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Mes responsabilités' })).toBeTruthy()
    // No session is planned: the programme stays one tap away.
    expect(screen.getByRole('link', { name: 'Modifier le programme' })).toBeTruthy()
  })

  it('opens Field Mode only when asked, and returns from it', async () => {
    show('/dashboard')
    fireEvent.click(await screen.findByRole('link', { name: 'Ouvrir le Mode Terrain' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Camp en cours' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Accueil normal' }))
    expect(await screen.findByRole('heading', { name: 'Mes responsabilités' })).toBeTruthy()
  })

  it('gives the responsibilities the full width when there is no news', async () => {
    show('/dashboard')
    const todo = await screen.findByRole('heading', { name: 'Mes responsabilités' })
    expect(todo.closest('section')!.parentElement!.className).toContain('lg:col-span-full')
  })

  it('keeps the space beside the calendar filled when no activity is coming', async () => {
    world.quiet = true
    show('/dashboard')
    const region = await screen.findByRole('region', { name: 'Prochaine activité' })
    await within(region).findByText('Rien de prévu pour le moment.')
    const cell = region.parentElement!
    expect(cell.contains(screen.getByRole('heading', { name: 'Mes responsabilités' }))).toBe(true)
    world.quiet = false
  })

  it('lists the menu by category', async () => {
    show('/dashboard')
    const menu = screen.getByRole('navigation', { name: 'Menu principal' })
    expect([...menu.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Principal', 'Troupe', 'Planning', 'Matériel', 'Plus'])
  })
})

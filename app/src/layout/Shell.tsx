import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useAvatar } from '../data/avatars'
import { Avatar } from './Avatar'
import { useConfig } from '../config/config'
import { useBrandImage } from '../config/useBrandImage'
import { usingEmulators } from '../firebase/app'
import { useI18n } from '../i18n/i18n'
import { Icon, type IconName } from './Icon'
import { useOverview } from './Overview'
import { Popover } from './Popover'
import { Loading } from './States'
import { Filters, Notifications } from './TopTools'

export interface NavEntry {
  to: string
  label: string
  icon?: IconName
}

export interface NavGroup {
  title: string
  items: NavEntry[]
}

const under = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`)

/** The most precise menu line for the screen shown: one with a matching tab wins over its page. */
function current(items: NavEntry[], pathname: string, search: string) {
  const tab = new URLSearchParams(search).get('tab')
  let best = ''
  for (const { to } of items) {
    const [path = '', query] = to.split('?')
    const hit = query ? pathname === path && new URLSearchParams(query).get('tab') === tab : under(pathname, path)
    if (hit && (to.length > best.length || query)) best = to
  }
  return best
}

export function Shell({ heading, groups, footerLink, bar = [] }: {
  heading: string
  /** The menu, by category. */
  groups: NavGroup[]
  footerLink?: NavEntry
  bar?: NavEntry[]
}) {
  const config = useConfig()
  const { language, t } = useI18n()
  const [open, setOpen] = useState(false)
  // Remembered on this device.
  const [narrow, setNarrow] = useState(() => localStorage.getItem('mls.menu') === 'narrow')
  const toggle = () => {
    localStorage.setItem('mls.menu', narrow ? 'wide' : 'narrow')
    setNarrow(!narrow)
  }
  // Classes that only apply to the narrowed menu.
  const slim = (classes: string) => (narrow ? classes : '')
  const { pathname, search } = useLocation()
  const crest = useBrandImage('crest')
  const brand = config.appearance.sidebar === 'brand'
  const here = current(groups.flatMap((g) => g.items), pathname, search)

  const main = useRef<HTMLElement>(null)
  const drawer = useRef<HTMLElement>(null)
  const last = useRef(pathname)
  const moved = useRef(false)
  useEffect(() => setOpen(false), [pathname, search])
  // Widened with the menu open: the fixed menu takes over and nothing stays blocked.
  useEffect(() => {
    const wide = window.matchMedia?.('(min-width: 64rem)')
    const close = () => wide?.matches && setOpen(false)
    wide?.addEventListener('change', close)
    return () => wide?.removeEventListener('change', close)
  }, [])
  useEffect(() => {
    // Not on arrival: only when moving from one screen to another.
    if (last.current === pathname) return
    last.current = pathname
    moved.current = true
    window.scrollTo(0, 0)
  }, [pathname])
  // Once the menu has closed: what it covers cannot take the focus.
  useEffect(() => {
    if (open || !moved.current) return
    moved.current = false
    main.current?.focus({ preventScroll: true })
  }, [pathname, open])

  useEffect(() => {
    if (!open) return
    drawer.current?.focus()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])

  const tool = `inline-flex size-11 shrink-0 items-center justify-center rounded-lg ${brand ? 'hover:bg-white/12' : 'text-primary hover:bg-primary-soft'}`

  return (
    <div className="min-h-screen">
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-primary">
        {t('skipToContent')}
      </a>
      <header inert={open} className={`sticky top-0 z-30 ${narrow ? 'lg:pl-20' : 'lg:pl-68'} transition-[padding] duration-200 print:pl-0 print:hidden ${brand ? 'bg-primary-dark text-white' : 'border-b border-line bg-white text-ink'}`}>
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center gap-x-2 px-2 sm:px-4 lg:px-6">
          <div className="flex h-16 min-w-0 flex-1 items-center gap-2">
            <button type="button" className={`${tool} lg:hidden`} aria-expanded={open} aria-controls="menu" aria-label={t('openMenu')} onClick={() => setOpen(true)}>
              <Icon name="menu" className="size-6" />
            </button>
            <Link to="/dashboard" className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg pr-2 lg:hidden">
              {crest.src && <img src={crest.src} alt="" className="h-10 w-9 shrink-0 rounded-md bg-white object-contain p-0.5" />}
              <span className="line-clamp-2 text-sm leading-tight font-bold sm:text-base">{config.brand.siteName[language]}</span>
            </Link>
          </div>
          <Filters />
          <div className="flex h-16 shrink-0 items-center gap-1">
            <Notifications className={tool} />
            <Account className={tool} />
          </div>
        </div>
      </header>

      {open && <button type="button" tabIndex={-1} aria-label={t('closeMenu')} className="fixed inset-0 z-40 bg-black/45 lg:hidden" onClick={() => setOpen(false)} />}
      <aside
        id="menu"
        ref={drawer}
        tabIndex={-1}
        className={`${open ? 'flex shadow-2xl' : 'hidden lg:flex'} fixed inset-y-0 left-0 z-50 w-[min(20rem,88vw)] flex-col overflow-y-auto border-r border-line bg-white text-ink outline-none transition-[width] duration-200 ${narrow ? 'lg:w-20' : 'lg:w-68'} print:hidden`}
      >
        <div className={`flex items-center justify-between gap-2 border-b border-line py-2 pr-2 pl-4 ${slim('lg:flex-col lg:px-2')}`}>
          <Link to="/dashboard" tabIndex={-1} className="flex min-h-12 min-w-0 items-center gap-3">
            {crest.src && <img src={crest.src} alt="" className="h-11 w-10 shrink-0 object-contain" />}
            <span className={`font-display text-base leading-tight font-bold ${slim('lg:sr-only')}`}>{config.brand.siteName[language]}</span>
          </Link>
          <button
            type="button"
            className="hidden size-11 shrink-0 items-center justify-center rounded-lg border-2 border-line hover:border-primary hover:bg-primary-soft lg:inline-flex"
            aria-label={t(narrow ? 'menuExpand' : 'menuCollapse')}
            title={t(narrow ? 'menuExpand' : 'menuCollapse')}
            aria-expanded={!narrow}
            aria-controls="menu"
            onClick={toggle}
          >
            <Icon name={narrow ? 'right' : 'left'} />
          </button>
          <button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-canvas lg:hidden" aria-label={t('closeMenu')} onClick={() => setOpen(false)}>
            <Icon name="close" />
          </button>
        </div>
        <nav aria-label={heading} className="flex-1 px-3 py-2">
          {groups.map((g) => (
            <div key={g.title} className="border-b border-line py-2 last:border-b-0">
              <p className={`px-3 py-1 text-xs font-bold tracking-wider text-muted uppercase ${slim('lg:sr-only')}`}>{g.title}</p>
              <ul>
                {g.items.map((entry) => (
                  <li key={entry.to}>
                    <Link
                      to={entry.to}
                      aria-current={entry.to === here ? 'page' : undefined}
                      onClick={() => setOpen(false)}
                      title={narrow ? entry.label : undefined}
                      className={`${slim('lg:justify-center lg:px-0')} flex min-h-11 items-center gap-3 rounded-lg px-3 text-base font-semibold transition-colors duration-150 ${entry.to === here ? 'bg-primary text-on-primary shadow-card' : 'hover:bg-primary-soft'}`}
                    >
                      {entry.icon && <Icon name={entry.icon} />}
                      <span className={slim('lg:sr-only')}>{entry.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-line px-3 py-2 text-sm font-semibold">
          {footerLink && (
            <Link to={footerLink.to} title={narrow ? footerLink.label : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-canvas ${slim('lg:justify-center lg:px-0')}`}>
              <Icon name="settings" />
              <span className={slim('lg:sr-only')}>{footerLink.label}</span>
            </Link>
          )}
          <Link to="/account" onClick={() => setOpen(false)} title={narrow ? t('account') : undefined} className={`flex min-h-11 items-center gap-3 rounded-lg px-3 hover:bg-canvas ${slim('lg:justify-center lg:px-0')}`}>
            <Icon name="user" />
            <span className={slim('lg:sr-only')}>{t('account')}</span>
          </Link>
        </div>
      </aside>

      <div className={`min-w-0 transition-[padding] duration-200 print:pl-0 ${narrow ? 'lg:pl-20' : 'lg:pl-68'}`} inert={open}>
        {usingEmulators && (
          <p role="note" className="border-b border-accent bg-accent-soft px-4 py-1.5 text-center text-xs font-medium">
            {t('developmentBuild')}
          </p>
        )}
        <main id="content" ref={main} tabIndex={-1} className={`mx-auto w-full max-w-[1560px] p-4 outline-none sm:px-6 lg:py-6 ${bar.length ? 'max-lg:pb-28' : ''} lg:px-8`}>
          {/* The menu stays while a screen is downloaded. */}
          <Suspense fallback={<Loading />}>
            {/* Keyed by screen so that each one settles in; filters and tabs do not replay it. */}
            <div key={pathname} className="screen-in">
              <Outlet />
            </div>
          </Suspense>
        </main>
      </div>

      {bar.length > 0 && (
        <nav inert={open} aria-label={t('quickNav')} className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
          {bar.map((entry) => (
            <NavLink
              key={entry.to}
              to={entry.to}
              className={({ isActive }) => `flex min-h-16 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs font-bold transition-colors ${isActive ? 'bg-primary-soft text-primary shadow-[inset_0_3px_0_var(--brand-primary)]' : 'text-muted'}`}
            >
              {entry.icon && <Icon name={entry.icon} className="size-6" />}
              {entry.label}
            </NavLink>
          ))}
          <button type="button" aria-expanded={open} aria-controls="menu" className="flex min-h-15 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-muted" onClick={() => setOpen(true)}>
            <Icon name="menu" className="size-6" />
            {t('navMore')}
          </button>
        </nav>
      )}
    </div>
  )
}

function Account({ className }: { className: string }) {
  const { session, signOut } = useAuth()
  const name = useOverview()?.name
  const { t } = useI18n()
  const src = useAvatar(session.status === 'active' ? session.identity.uid : '-')
  if (session.status !== 'active') return null
  const { identity, access, isOwner } = session
  return (
    <Popover label={t('accountMenu')} className={className} button={src ? <Avatar src={src} name="" className="size-9" /> : <Icon name="user" className="size-6" />}>
      <div className="border-b border-line px-2 py-1.5">
        {name && <p className="font-bold">{name}</p>}
        <p className="break-all text-muted">{identity.email}</p>
        <p className="text-muted">{[isOwner && t('platformOwner'), access?.enabled && t(access.role)].filter(Boolean).join(' · ')}</p>
      </div>
      <Link to="/account" className="flex min-h-11 items-center gap-3 rounded-lg px-2 font-semibold hover:bg-canvas">
        <Icon name="settings" />
        {t('account')}
      </Link>
      <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-2 text-left font-semibold hover:bg-canvas" onClick={() => void signOut()}>
        <Icon name="external" />
        {t('signOut')}
      </button>
    </Popover>
  )
}

import { z } from 'zod'
import { ROLES } from '../auth/model'
import { EDITABLE_KEYS, SHARED_TITLES } from '../i18n/keys'
import { contrast, onColor } from '../theme/color'
import { STATIC_ASSETS } from './staticAssets'

const MODULE_IDS = ['dashboard', 'members', 'attendance', 'inventory', 'events', 'calendar', 'progression', 'group'] as const
/** The dashboard and group management are always in the menu of those allowed to see them. */
export const HIDEABLE_MODULES = ['members', 'attendance', 'inventory', 'events', 'progression'] as const
export const FEATURE_IDS = ['inventory', 'attendance', 'events', 'progression'] as const
const WIDGET_IDS = [
  'activeMembers',
  'attendanceRate',
  'eventRegistrations',
  'attendanceByUnit',
] as const

export type ModuleId = (typeof MODULE_IDS)[number]

const label = z.string().trim().min(1).max(80)
const bilingual = z.strictObject({ fr: label, en: label })
export type Bilingual = z.infer<typeof bilingual>
const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'colour')

// Either a file shipped with the app or an uploaded brand image: never a URL.
const ref = z
  .string()
  .refine((r) => (r.startsWith('static:') && r.slice(7) in STATIC_ASSETS) || /^upload:[A-Za-z0-9-]{1,40}$/.test(r), 'image')
const brandImage = z.strictObject({ ref, alt: bilingual })

const noDuplicates = (items: string[]) => new Set(items).size === items.length
const idList = <const T extends readonly [string, ...string[]]>(ids: T) =>
  z.array(z.enum(ids)).refine(noDuplicates, 'duplicate')

const overrides = z.record(z.string(), z.string().trim().min(1).max(200)).refine(
  (map) => Object.keys(map).every((key) => (EDITABLE_KEYS as readonly string[]).includes(key)),
  'protected or unknown text',
)

export const HOME_SECTIONS = ['upcoming', 'announcements', 'calendar', 'todo', 'figures'] as const
export type HomeSection = (typeof HOME_SECTIONS)[number]
export const CALENDAR_VIEWS = ['month', 'week', 'agenda'] as const

const category = z.strictObject({ label: bilingual, color: hex })
/** A picture id from the leaders' photo store, or empty. */
const picture = z.string().regex(/^[A-Za-z0-9]{0,40}$/)
const monthDay = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/, 'date')

const BUILT_IN_CATEGORIES = {
  camps: { label: { fr: 'Camps', en: 'Camps' }, color: '#0E8644' },
  meetings: { label: { fr: 'Réunions', en: 'Meetings' }, color: '#004990' },
  outings: { label: { fr: 'Sorties', en: 'Outings' }, color: '#B45309' },
  councils: { label: { fr: 'Conseils des chefs', en: 'Leaders’ councils' }, color: '#6D28D9' },
  deadlines: { label: { fr: 'Échéances', en: 'Deadlines' }, color: '#B91C1C' },
  reminders: { label: { fr: 'Rappels', en: 'Reminders' }, color: '#0F766E' },
  other: { label: { fr: 'Autres événements', en: 'Other events' }, color: '#475569' },
}

export const DEFAULT_HOME = {
  sections: [...HOME_SECTIONS] as HomeSection[],
  hidden: [] as HomeSection[],
  layout: 'split' as const,
  headerPhoto: '',
  seasons: [] as { from: string; to: string; photo: string }[],
  unitPhotos: {} as Record<string, string>,
  categories: BUILT_IN_CATEGORIES as Record<string, { label: { fr: string; en: string }; color: string }>,
  calendarView: 'month' as const,
  subUnitEvents: false,
  announcements: { shown: 3 },
  fieldMode: { enabled: true, menu: true },
}

const home = z.strictObject({
  sections: idList(HOME_SECTIONS),
  hidden: idList(HOME_SECTIONS),
  layout: z.enum(['split', 'single']),
  headerPhoto: picture,
  seasons: z.array(z.strictObject({ from: monthDay, to: monthDay, photo: picture })).max(6),
  unitPhotos: z.record(z.string().max(40), picture),
  categories: z.record(z.string().regex(/^[a-z0-9-]{1,40}$/), category),
  calendarView: z.enum(CALENDAR_VIEWS),
  subUnitEvents: z.boolean(),
  announcements: z.strictObject({ shown: z.number().int().min(1).max(3) }),
  fieldMode: z.strictObject({ enabled: z.boolean(), menu: z.boolean() }),
})

/** Settings published before the calendar existed still load. */
const addCalendar = (value: unknown) => {
  const nav = value as { order?: string[]; labels?: Record<string, unknown> } | null
  if (!nav?.order || !nav.labels || nav.order.includes('calendar')) return value
  const order = [...nav.order]
  order.splice(order.indexOf('events') + 1, 0, 'calendar')
  return { ...nav, order, labels: { ...nav.labels, calendar: { fr: 'Calendrier', en: 'Calendar' } } }
}

/** Figures that never showed anything: settings saved with them still load. */
function dropRetired(value: unknown) {
  const dashboard = value as { order?: unknown; hidden?: unknown } | null
  if (!Array.isArray(dashboard?.order) || !Array.isArray(dashboard.hidden)) return value
  const keep = (id: unknown) => id !== 'inventoryAlerts' && id !== 'upcomingEvents'
  return { ...dashboard, order: dashboard.order.filter(keep), hidden: dashboard.hidden.filter(keep) }
}

export const siteConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    brand: z.strictObject({ siteName: bilingual, crest: brandImage, wordmark: brandImage, affiliate: brandImage }),
    appearance: z.strictObject({
      primary: hex.refine((c) => contrast(c, '#FFFFFF') >= 4.5, 'contrast'),
      positive: hex.refine((c) => contrast(c, onColor(c)) >= 4.5, 'contrast'),
      accent: hex.refine((c) => contrast(c, onColor(c)) >= 4.5, 'contrast'),
      negative: hex.refine((c) => contrast(c, onColor(c)) >= 4.5, 'contrast'),
      sidebar: z.enum(['brand', 'light']),
      density: z.enum(['comfortable', 'compact']),
      textScale: z.enum(['normal', 'large']),
    }),
    dashboard: z.preprocess(dropRetired, z.strictObject({ order: idList(WIDGET_IDS), hidden: idList(WIDGET_IDS) })),
    navigation: z.preprocess(addCalendar, z.strictObject({
      order: idList(MODULE_IDS).refine((o) => o.length === MODULE_IDS.length, 'every module once'),
      labels: z.record(z.enum(MODULE_IDS), bilingual),
      hiddenFor: z.partialRecord(z.enum(HIDEABLE_MODULES), z.array(z.enum(ROLES)).refine(noDuplicates, 'duplicate')),
    })),
    home: home.default(DEFAULT_HOME),
    features: z.strictObject({
      inventory: z.boolean(),
      attendance: z.boolean(),
      events: z.boolean(),
      progression: z.boolean(),
      // Added later: settings published before it keep photos on.
      inventoryPhotos: z.boolean().default(true),
    }),
    text: z.strictObject({ fr: overrides, en: overrides }),
  })
  .refine((c) => SHARED_TITLES.every((key) => c.text.fr[key] === c.text.en[key]), {
    message: 'titles must match',
    path: ['text'],
  })

export type SiteConfig = z.infer<typeof siteConfigSchema>

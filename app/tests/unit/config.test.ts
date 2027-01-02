import { describe, expect, it } from 'vitest'
import { defaultConfig, resolveConfig } from '../../src/config/config'
import { diff } from '../../src/config/diff'
import { siteConfigSchema } from '../../src/config/schema'
import { en } from '../../src/i18n/en'
import { fr } from '../../src/i18n/fr'
import { SHARED_TITLES } from '../../src/i18n/keys'
import { contrast, onColor } from '../../src/theme/color'

const copy = () => structuredClone(defaultConfig)

describe('site config', () => {
  it('accepts the bundled defaults', () => {
    expect(siteConfigSchema.safeParse(defaultConfig).success).toBe(true)
  })

  it.each([
    ['a remote image', (c: any) => (c.brand.crest.ref = 'https://example.com/x.png')],
    ['an unknown shipped image', (c: any) => (c.brand.crest.ref = 'static:nope')],
    ['CSS in a colour', (c: any) => (c.appearance.primary = 'red;}body{display:none')],
    ['an unreadable primary colour', (c: any) => (c.appearance.primary = '#FFEE00')],
    ['an unknown widget', (c: any) => (c.dashboard.order[0] = 'custom')],
    ['a duplicate module', (c: any) => (c.navigation.order[0] = c.navigation.order[1])],
    ['a missing module', (c: any) => c.navigation.order.pop()],
    ['hiding group management', (c: any) => (c.navigation.hiddenFor.group = ['groupLeader'])],
    ['rewording a safety notice', (c: any) => (c.text.fr.approvalNotice = 'x')],
    ['a translated scout title', (c: any) => (c.text.en.unitLeader = 'Unit boss')],
    ['an extra key', (c: any) => (c.script = 'alert(1)')],
  ])('rejects %s and falls back to defaults', (_name, mutate) => {
    const config = copy()
    mutate(config)
    expect(siteConfigSchema.safeParse(config).success).toBe(false)
    expect(resolveConfig(config)).toBe(defaultConfig)
  })

  it('still loads settings saved with the two removed figures', () => {
    const old: any = copy()
    old.dashboard.order.push('upcomingEvents')
    old.dashboard.hidden.push('inventoryAlerts')
    expect(siteConfigSchema.parse(old).dashboard).toEqual(defaultConfig.dashboard)
  })

  it('reports exactly what changed between versions', () => {
    const next = copy()
    next.appearance.sidebar = 'light'
    next.dashboard.hidden.push('activeMembers')
    expect(diff(defaultConfig, next).map((d) => d.path)).toEqual(['appearance › sidebar', 'dashboard › hidden'])
  })
})

describe('translations', () => {
  it('has a non-empty French and English text for every key', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(fr).sort())
    for (const text of [...Object.values(fr), ...Object.values(en)]) expect(text.trim()).not.toBe('')
  })
})

describe('scout titles', () => {
  it('are the same in French and English', () => {
    for (const key of SHARED_TITLES) expect(en[key]).toBe(fr[key])
  })

  it('never appear translated inside an English sentence', () => {
    for (const text of Object.values(en)) expect(text).not.toMatch(/(?<!\p{L})((sub-?)?units?|patrols?|six(es)?|troop)(?!\p{L})/iu)
  })
})

describe('theme contrast', () => {
  it('keeps text readable on every default brand colour', () => {
    const { primary, positive, accent, negative } = defaultConfig.appearance
    for (const background of [primary, positive, accent, negative]) {
      expect(contrast(background, onColor(background))).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('never puts white text on gold', () => {
    expect(onColor(defaultConfig.appearance.accent)).not.toBe('#FFFFFF')
  })
})

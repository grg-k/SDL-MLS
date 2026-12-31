import { describe, expect, it } from 'vitest'
import { appliesTo, visibleEntries, type Award } from '../../src/progression/model'

const entry = (id: string, applicableUnitTypes: string[] = [], active = true) => ({ id, applicableUnitTypes, active })

describe('progression', () => {
  it('applies an entry to every branch unless branches are listed', () => {
    expect(appliesTo(entry('a'), 'Clan')).toBe(true)
    expect(appliesTo(entry('a', ['Meute']), 'Meute')).toBe(true)
    expect(appliesTo(entry('a', ['Meute']), 'Clan')).toBe(false)
    expect(appliesTo(entry('a', [], false), 'Clan')).toBe(false)
  })

  it('keeps what was recorded in an earlier branch or before retirement', () => {
    const award: Award = { status: 'awarded', awardDate: '2025-01-01', unitId: 'u', subUnitId: null }
    const list = [entry('cub', ['Meute']), entry('old', [], false), entry('other', ['Meute'])]
    expect(visibleEntries(list, { cub: award, old: award }, 'Troupe').map((e) => e.id)).toEqual(['cub', 'old'])
  })
})

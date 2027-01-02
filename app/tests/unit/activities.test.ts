import { inTerm, nextSaturday, saturdayFrom, termDays, TERMS } from '../../src/activities/term'
import { describe, expect, it } from 'vitest'
import { ACTIVITY_TYPES, findType, mergeTypes, isDriveUrl, progress, readState, scoutYear, statusOf } from '../../src/activities/model'

describe('activities', () => {
  it('starts the scout year on 1 September', () => {
    expect(scoutYear('2026-08-31')).toBe(2025)
    expect(scoutYear('2026-09-01')).toBe(2026)
  })

  it('reads older states and derives "ongoing" from the dates', () => {
    expect(readState('planned')).toBe('preparation')
    expect(readState('done')).toBe('completed')
    const a = { fromDate: '2026-07-01', toDate: '2026-07-10' }
    expect(statusOf({ ...a, state: 'scheduled' }, '2026-07-05')).toBe('ongoing')
    expect(statusOf({ ...a, state: 'draft' }, '2026-07-05')).toBe('draft')
    expect(statusOf({ ...a, state: 'cancelled' }, '2026-07-05')).toBe('cancelled')
  })

  it('gives every type the core sections, and camps more', () => {
    for (const type of ACTIVITY_TYPES) expect(type.sections).toEqual(expect.arrayContaining(['programme', 'materials', 'budget', 'documents']))
    expect(findType(ACTIVITY_TYPES, 'reunion').sections).not.toContain('menu')
    expect(findType(ACTIVITY_TYPES, 'camp-ete').sections).toContain('menu')
    expect(findType(ACTIVITY_TYPES, 'unknown').id).toBe('sortie')
    const added = { ...findType(ACTIVITY_TYPES, 'reunion'), id: 'new', order: 0 }
    expect(mergeTypes([added, { ...added, id: 'reunion', active: false }])).toHaveLength(ACTIVITY_TYPES.length + 1)
  })

  it('measures progress on the switched-on sections, without the Bilan', () => {
    expect(progress({ sections: ['programme', 'materials', 'bilan'], ready: ['programme', 'menu', 'bilan'] })).toEqual({ done: 1, total: 2 })
  })

  it('accepts only Google Drive and Docs addresses', () => {
    expect(isDriveUrl('https://drive.google.com/drive/folders/x')).toBe(true)
    expect(isDriveUrl('https://docs.google.com/document/d/x')).toBe(true)
    expect(isDriveUrl('https://drive.google.com.evil.example/x')).toBe(false)
    expect(isDriveUrl('http://drive.google.com/x')).toBe(false)
  })
})

describe('trimestres', () => {
  it('finds the Saturday for the next réunion', () => {
    expect(saturdayFrom('2027-01-02')).toBe('2027-01-02')
    expect(saturdayFrom('2027-01-03')).toBe('2027-01-09')
    expect(nextSaturday('2027-01-02')).toBe('2027-01-09')
    expect(nextSaturday('2026-12-31')).toBe('2027-01-02')
  })

  it('start and end on days that belong to them', () => {
    for (const term of TERMS) for (const day of termDays(2026, term)) expect(inTerm(day, 2026, term)).toBe(true)
  })
})

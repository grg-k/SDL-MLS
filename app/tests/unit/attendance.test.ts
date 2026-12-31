import { describe, expect, it } from 'vitest'
import { newRecords, periodStart, rate, readEntry, sheetsRate, tally, type Entry, type Sheet } from '../../src/attendance/model'
import type { Member } from '../../src/members/model'

const entry = (status: Entry['status']): Entry => ({ name: 'x', subUnitId: null, status, reasonId: null })

describe('attendance rate', () => {
  it('is (present + late) / (present + late + absent)', () => {
    expect(rate(tally(['present', 'late', 'absent', 'excused', 'unmarked'].map((s) => entry(s as Entry['status']))))).toBe(67)
  })

  it('is empty rather than zero when nothing counts', () => {
    expect(rate(tally([entry('excused'), entry('unmarked')]))).toBeNull()
  })

  it('ignores drafts', () => {
    const sheet = (state: Sheet['state'], status: Entry['status']) => ({ state, records: { a: entry(status) } }) as unknown as Sheet
    expect(sheetsRate([sheet('finalized', 'present'), sheet('draft', 'absent')])).toBe(100)
  })

  it('reads a damaged entry as unmarked', () => {
    expect(readEntry({ status: 'asleep' }).status).toBe('unmarked')
    expect(readEntry(null)).toMatchObject({ name: '—', status: 'unmarked' })
  })
})

describe('periods', () => {
  it('start the scout year on 1 September', () => {
    expect(periodStart('year', new Date(2026, 11, 29))).toBe('2026-09-01')
    expect(periodStart('year', new Date(2027, 2, 1))).toBe('2026-09-01')
    expect(periodStart('month', new Date(2026, 11, 29))).toBe('2026-11-29')
  })
})

describe('a new sheet', () => {
  const member = (id: string, subUnitId: string, archived = false) =>
    ({ id, firstName: id, lastName: 'T', unitId: 'troupe', subUnitId, archived }) as Member

  it('lists the active members of the chosen unit or sub-unit', () => {
    const members = [member('a', 'aigles'), member('b', 'lions'), member('c', 'aigles', true)]
    expect(Object.keys(newRecords(members, 'troupe', null))).toEqual(['a', 'b'])
    expect(Object.keys(newRecords(members, 'troupe', 'aigles'))).toEqual(['a'])
  })
})

import { describe, expect, it } from 'vitest'
import { fullName, memberTitle } from '../../src/members/branches'
import { exportRows, parseCsv, parseDay, planImport, toCsv } from '../../src/members/csv'
import type { Member, Org } from '../../src/members/model'

const org: Org = {
  units: [
    { id: 'troupe', name: 'Troupe Mousquetaires', type: 'Troupe', sex: 'M', order: 0, active: true },
    { id: 'clan', name: 'Clan Horizon', type: 'Clan', sex: 'F', order: 1, active: true },
  ],
  subUnits: [{ id: 'aigles', unitId: 'troupe', name: 'Patrouille Aigles', type: 'Patrouille', order: 0, active: true }],
}
const existing: Member[] = [
  { id: 'm', firstName: 'Élie', lastName: 'Exemple', unitId: 'troupe', subUnitId: null, active: true, joinedAt: null, archived: false, lastTransferId: null },
]
const plan = (csv: string, allowed: (u: string) => boolean = () => true) => planImport(csv, org, existing, allowed)

describe('CSV files', () => {
  it('reads semicolons or commas, quotes and line breaks', () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\n\n')).toEqual([['a', 'b'], ['x;1', 'say "hi"']])
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })

  it('neutralises spreadsheet formulas on export', () => {
    for (const bad of ['=1+1', '+1', '-1', '@x']) expect(toCsv([[bad]])).toBe(`\uFEFF'${bad}\r\n`)
  })

  it('accepts real days only', () => {
    expect(parseDay('5/9/2024')).toBe('2024-09-05')
    expect(parseDay('2024-02-29')).toBe('2024-02-29')
    expect(parseDay('2023-02-29')).toBeUndefined()
    expect(parseDay('yesterday')).toBeUndefined()
    expect(parseDay('')).toBeNull()
  })

  it('can re-import its own export, flagging everyone as already present', () => {
    const rows = plan(toCsv(exportRows(existing, org)))
    expect(rows).toMatchObject([{ problem: null, duplicate: true, member: { unitId: 'troupe' } }])
  })
})

describe('import preview', () => {
  const header = 'First name,Last name,Unit,Sub-unit,Joined\n'

  it('explains each bad row', () => {
    const rows = plan(header + ',X,Troupe Mousquetaires,,\nA,B,Nowhere,,\nC,D,Clan Horizon,Aigles,\nE,F,Troupe Mousquetaires,,31/02/2024\nG,H,Mousquetaires,Aigles,')
    expect(Array.isArray(rows) && rows.map((r) => r.problem)).toEqual(['mbrErrName', 'mbrErrUnit', 'mbrErrSubUnit', 'mbrErrDate', null])
  })

  it('refuses units outside the importer’s scope', () => {
    expect(plan(header + 'A,B,Clan Horizon,,', (u) => u === 'troupe')).toMatchObject([{ problem: 'mbrErrScope' }])
  })

  it('finds duplicates ignoring accents and case, also inside the file', () => {
    const rows = plan(header + 'elie,EXEMPLE,Troupe Mousquetaires,,\nNew,One,Troupe Mousquetaires,,\nnew,one,Clan Horizon,,')
    expect(Array.isArray(rows) && rows.map((r) => r.duplicate)).toEqual([true, false, true])
  })

  it('refuses a file without the needed columns or with too many rows', () => {
    expect(plan('a,b\n1,2')).toBe('mbrErrColumns')
    expect(plan(header + 'A,B,Troupe Mousquetaires,,\n'.repeat(501))).toBe('mbrErrTooMany')
  })
})

describe('unit names', () => {
  it('carry the branch once', () => {
    expect(fullName('Troupe', ' Mousquetaires ')).toBe('Troupe Mousquetaires')
    expect(fullName('Meute', 'meute Bagheera')).toBe('Meute Bagheera')
  })
})

describe('member titles', () => {
  it('follow the branch and whether the unit is for boys or girls', () => {
    expect(memberTitle({ type: 'Meute', sex: 'M' }, 2)).toBe('Louveteaux')
    expect(memberTitle({ type: 'Troupe', sex: 'F' })).toBe('Éclaireuse')
    expect(memberTitle({ type: 'Clan', sex: 'M' })).toBe('Routier')
  })
})

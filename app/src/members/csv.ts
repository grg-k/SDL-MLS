import { shortName } from './branches'
import { fold, nameKey, type Member, type Org } from './model'

export const MAX_ROWS = 500
export const HEADERS = ['Prénom', 'Nom', 'Unité', 'Sous-unité', 'Date d’adhésion'] as const

/** Accepted column titles, in French or English. */
const COLUMNS = {
  firstName: ['prenom', 'first name', 'firstname'],
  lastName: ['nom', 'last name', 'lastname'],
  unit: ['unite', 'unit'],
  subUnit: ['sous-unite', 'sous unite', 'sub-unit', 'subunit', 'sub unit'],
  joinedAt: ['date d’adhesion', "date d'adhesion", 'joined', 'joined at'],
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  // French spreadsheets separate with semicolons.
  const header = text.split(/\r?\n/, 1)[0] ?? ''
  const separator = header.split(';').length >= header.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = false
    } else if (c === '"' && cell === '') quoted = true
    else if (c === separator) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) rows.push([...row, cell])
  return rows.filter((r) => r.some((value) => value.trim() !== ''))
}

/** A cell starting with these is run as a formula by spreadsheet programs. */
const escapeCell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** With a byte order mark, so spreadsheet programs read accents correctly. */
export const toCsv = (rows: readonly (readonly string[])[]) =>
  '\uFEFF' + rows.map((r) => r.map(escapeCell).join(';')).join('\r\n') + '\r\n'

export function exportRows(members: Member[], org: Org): string[][] {
  const name = (list: { id: string; name: string }[], id: string | null) => list.find((u) => u.id === id)?.name ?? ''
  return [
    [...HEADERS],
    ...members.map((m) => [m.firstName, m.lastName, name(org.units, m.unitId), name(org.subUnits, m.subUnitId), m.joinedAt ?? '']),
  ]
}

/** Reads YYYY-MM-DD or the French DD/MM/YYYY; returns undefined when it is not a real day. */
export function parseDay(value: string): string | null | undefined {
  const text = value.trim()
  if (!text) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text)?.map((v, i, a) => [v, a[3]!, a[2]!, a[1]!][i]!)
  if (!match) return undefined
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(y, m - 1, d))
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined
  return date.toISOString().slice(0, 10)
}

export type RowProblem = 'mbrErrName' | 'mbrErrUnit' | 'mbrErrSubUnit' | 'mbrErrScope' | 'mbrErrDate'

export interface ImportRow {
  line: number
  member: Pick<Member, 'firstName' | 'lastName' | 'unitId' | 'subUnitId' | 'joinedAt'>
  problem: RowProblem | null
  duplicate: boolean
}

export function planImport(
  text: string,
  org: Org,
  existing: Member[],
  allowedUnit: (unitId: string) => boolean,
): ImportRow[] | 'mbrErrColumns' | 'mbrErrTooMany' {
  const [header, ...lines] = parseCsv(text)
  const titles = (header ?? []).map(fold)
  const column = (key: keyof typeof COLUMNS) => titles.findIndex((t) => COLUMNS[key].includes(t))
  const at = { firstName: column('firstName'), lastName: column('lastName'), unit: column('unit'), subUnit: column('subUnit'), joinedAt: column('joinedAt') }
  if (at.firstName < 0 || at.lastName < 0 || at.unit < 0) return 'mbrErrColumns'
  if (lines.length > MAX_ROWS) return 'mbrErrTooMany'

  const seen = new Set(existing.map(nameKey))
  return lines.map((cells, i) => {
    // Undo the protective apostrophe added by our own export.
    const get = (index: number) => (cells[index] ?? '').replace(/^'(?=[=+\-@])/, '').trim()
    const firstName = get(at.firstName)
    const lastName = get(at.lastName)
    // "Troupe Mousquetaires" or just "Mousquetaires".
    const matches = (u: { name: string; type: string }, typed: string) =>
      [u.name, shortName(u.type, u.name)].some((n) => fold(n) === fold(typed))
    const exact = org.units.filter((u) => u.active && fold(u.name) === fold(get(at.unit)))
    const loose = org.units.filter((u) => u.active && matches(u, get(at.unit)))
    const unit = exact[0] ?? (loose.length === 1 ? loose[0] : undefined)
    const subName = get(at.subUnit)
    const subUnit = subName ? org.subUnits.find((s) => s.active && s.unitId === unit?.id && matches(s, subName)) : null
    const joinedAt = parseDay(get(at.joinedAt))
    const problem: RowProblem | null =
      !firstName || !lastName || firstName.length > 60 || lastName.length > 60
        ? 'mbrErrName'
        : !unit
          ? 'mbrErrUnit'
          : !allowedUnit(unit.id)
            ? 'mbrErrScope'
            : subName && !subUnit
              ? 'mbrErrSubUnit'
              : joinedAt === undefined
                ? 'mbrErrDate'
                : null
    const key = nameKey({ firstName, lastName })
    const duplicate = !problem && seen.has(key)
    if (!problem) seen.add(key)
    return {
      line: i + 2,
      member: { firstName, lastName, unitId: unit?.id ?? '', subUnitId: subUnit?.id ?? null, joinedAt: joinedAt ?? null },
      problem,
      duplicate,
    }
  })
}

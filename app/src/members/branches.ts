/** The group's three age branches. Each has its own kind of sub-unit and its own name for members. */
export const BRANCHES = {
  Meute: { subUnit: 'Sizaine', ages: '8–12', M: ['Louveteau', 'Louveteaux'], F: ['Louvette', 'Louvettes'] },
  Troupe: { subUnit: 'Patrouille', ages: '12–17', M: ['Éclaireur', 'Éclaireurs'], F: ['Éclaireuse', 'Éclaireuses'] },
  Clan: { subUnit: 'Équipe', ages: '17+', M: ['Routier', 'Routiers'], F: ['Pionnière', 'Pionnières'] },
} as const

export type Branch = keyof typeof BRANCHES
export const BRANCH_NAMES = Object.keys(BRANCHES) as Branch[]
/** A unit is all boys or all girls. */
export type Sex = 'M' | 'F'

/** Scout wording, identical in French and English. */
export const memberTitle = (unit: { type: Branch; sex: Sex }, count = 1) => BRANCHES[unit.type][unit.sex][count > 1 ? 1 : 0]

/** "Troupe" + "Mousquetaires" -> "Troupe Mousquetaires", without repeating the kind. */
export function fullName(kind: string, typed: string): string {
  const name = typed.trim()
  return name.toLowerCase().startsWith(`${kind.toLowerCase()} `) ? `${kind} ${name.slice(kind.length + 1).trim()}` : `${kind} ${name}`
}

export const shortName = (kind: string, name: string) => (name.startsWith(`${kind} `) ? name.slice(kind.length + 1) : name)

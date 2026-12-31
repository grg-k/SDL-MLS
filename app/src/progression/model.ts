import type { Branch } from '../members/branches'

export const PROGRESS_CATALOGS = ['milestones', 'badges'] as const
export type ProgressCatalog = (typeof PROGRESS_CATALOGS)[number]
export type ProgressStatus = 'inProgress' | 'awarded'

export interface Award {
  status: ProgressStatus
  /** Calendar day, YYYY-MM-DD. Only when awarded. */
  awardDate: string | null
  /** Unit and sub-unit when this was recorded: members can move later. */
  unitId: string
  subUnitId: string | null
}

/** One member's milestones and badges, by catalogue entry id. */
export type Progress = Record<ProgressCatalog, Record<string, Award>>

export const emptyProgress = (): Progress => ({ milestones: {}, badges: {} })

/** An entry with no branch listed applies to all of them. */
export const appliesTo = (entry: { active: boolean; applicableUnitTypes: string[] }, branch: Branch | undefined) =>
  entry.active && (entry.applicableUnitTypes.length === 0 || (!!branch && entry.applicableUnitTypes.includes(branch)))

/** What to show for a member: what applies to the branch, plus anything already recorded (from an earlier branch). */
export const visibleEntries = <T extends { id: string; active: boolean; applicableUnitTypes: string[] }>(
  entries: T[],
  records: Record<string, Award>,
  branch: Branch | undefined,
) => entries.filter((e) => e.id in records || appliesTo(e, branch))

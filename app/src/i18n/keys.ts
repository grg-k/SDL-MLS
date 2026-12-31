import { fr, type MessageKey } from './fr'

/** Scout titles and terms are never translated: one wording for both languages. */
export const SHARED_TITLES: readonly MessageKey[] = [
  'groupLeader',
  'unitLeader',
  'subUnitLeader',
  'unit',
  'units',
  'subUnits',
]

/** Safety and error messages cannot be reworded from /admin. */
const PROTECTED: readonly MessageKey[] = [
  'developmentBuild',
  'notConfigured',
  'localTest',
  'approvalNotice',
  'signInFailed',
  'genericError',
  'pageNotFound',
]

export const EDITABLE_KEYS = (Object.keys(fr) as MessageKey[]).filter(
  (key) => !PROTECTED.includes(key) && !key.startsWith('cfg'),
)

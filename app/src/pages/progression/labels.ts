import type { MessageKey } from '../../i18n/fr'
import type { ProgressStatus } from '../../progression/model'

export const PROGRESS_KEYS: Record<ProgressStatus, MessageKey> = { inProgress: 'prgInProgress', awarded: 'prgAwarded' }
export const progressChip = (status: ProgressStatus) =>
  `rounded-full px-2 py-0.5 text-xs font-bold ${status === 'awarded' ? 'border border-positive bg-white text-positive' : 'bg-accent/25'}`

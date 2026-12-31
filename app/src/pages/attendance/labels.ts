import type { Status } from '../../attendance/model'
import type { MessageKey } from '../../i18n/fr'

export const STATUS_KEYS: Record<Status, MessageKey> = {
  present: 'attPresent',
  absent: 'attAbsent',
  late: 'attLate',
  excused: 'attExcused',
  unmarked: 'attUnmarked',
}

export const STATUS_STYLES: Record<Status, string> = {
  present: 'border-positive bg-positive text-white',
  absent: 'border-negative bg-negative text-white',
  late: 'border-accent bg-accent text-ink',
  excused: 'border-primary bg-primary text-white',
  unmarked: 'border-line bg-white text-ink',
}

export const percent = (value: number | null) => (value === null ? '—' : `${value} %`)

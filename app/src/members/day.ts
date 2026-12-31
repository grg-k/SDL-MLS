import { Timestamp } from 'firebase/firestore'

/** Calendar days (YYYY-MM-DD) are stored at noon UTC, so they read the same in any time zone. */
export const toDay = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString().slice(0, 10) : null)
export const fromDay = (value: string | null) => (value ? Timestamp.fromDate(new Date(`${value}T12:00:00Z`)) : null)

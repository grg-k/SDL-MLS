import { arrayRemove, arrayUnion, collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, type DocumentData } from 'firebase/firestore'
import { GROUP_ID, isCp, isManager, type Session } from '../auth/model'
import { ACTIVITY_TYPES, findType, PATROL_TYPES, readState, type Section, type State } from '../activities/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'

type Active = Extract<Session, { status: 'active' }>

export interface Line {
  /** Stable, so the reservation or request made for this line always has the same id. */
  key: string
  itemId: string | null
  what: string
  quantity: number
}

export interface Activity {
  id: string
  title: string
  /** Null for an activity of the whole group. */
  unitId: string | null
  fromDate: string
  toDate: string
  place: string
  lines: Line[]
  state: State
  createdBy: string
  typeId: string
  subUnitId: string | null
  /** Sections switched on, and those a leader has marked ready. */
  sections: Section[]
  ready: Section[]
  driveUrl: string
  /** Responsible leaders, as written. */
  leads: string
  archived: boolean
  /** HH:MM, or empty when no hours were given. */
  startTime?: string
  endTime?: string
  /** The activity this one was copied from. */
  sourceId: string | null
  capacity: number | null
  /** Places taken; kept by the rules in step with the registrations. */
  count: number
  lastMember: string | null
}

const path = `groups/${GROUP_ID}/activities`
export const newActivityId = () => doc(collection(db, path)).id
export const lineId = (activity: Activity, line: Line) => `${activity.id}_${line.key}`

function toActivity(id: string, x: DocumentData): Activity {
  // The rules cannot check each line, so anything malformed is left out.
  const lines = (x.lines as Line[]).filter((l) => typeof l?.key === 'string' && typeof l.what === 'string' && typeof l.quantity === 'number')
  const typeId: string = x.typeId ?? 'sortie'
  return {
    ...(x as Activity),
    id,
    lines,
    fromDate: toDay(x.fromDate) ?? '',
    toDate: toDay(x.toDate) ?? '',
    state: readState(x.state),
    typeId,
    subUnitId: x.subUnitId ?? null,
    sections: x.sections ?? findType(ACTIVITY_TYPES, typeId).sections,
    ready: x.ready ?? [],
    driveUrl: x.driveUrl ?? '',
    leads: x.leads ?? '',
    archived: x.archived ?? false,
    sourceId: x.sourceId ?? null,
  }
}

export function watchActivities(session: Active, onList: (list: Activity[]) => void, onError: () => void) {
  const all = collection(db, path)
  const queries = isManager(session)
    ? [query(all)]
    : isCp(session)
      ? [query(all, where('subUnitId', 'in', session.access!.subUnitIds), where('typeId', 'in', PATROL_TYPES))]
      : [null, ...session.access!.unitIds].map((id) => query(all, where('unitId', '==', id)))
  const parts: Activity[][] = queries.map(() => [])
  const stops = queries.map((q, i) =>
    onSnapshot(
      q,
      (snapshot) => {
        parts[i] = snapshot.docs.map((d) => toActivity(d.id, d.data()))
        onList(parts.flat().sort((a, b) => a.fromDate.localeCompare(b.fromDate)))
      },
      onError,
    ),
  )
  return () => stops.forEach((stop) => stop())
}

export function watchActivity(id: string, onActivity: (activity: Activity | null) => void, onError: () => void) {
  return onSnapshot(doc(db, path, id), (d) => onActivity(d.exists() ? toActivity(d.id, d.data()) : null), onError)
}

export function createActivity({ id, fromDate, toDate, ...rest }: Activity) {
  return setDoc(doc(db, path, id), { ...rest, fromDate: fromDay(fromDate), toDate: fromDay(toDate), updatedAt: serverTimestamp() })
}

const change = (id: string, fields: object) => updateDoc(doc(db, path, id), { ...fields, updatedAt: serverTimestamp() })
// Array operations, so two leaders editing one list do not overwrite each other.
export const addLine = (id: string, line: Line) => change(id, { lines: arrayUnion(line) })
export const removeLine = (id: string, line: Line) => change(id, { lines: arrayRemove(line) })
export const setActivityState = (id: string, state: State) => change(id, { state })
export const setArchived = (id: string, archived: boolean) => change(id, { archived })
export const setReady = (id: string, section: Section, ready: boolean) => change(id, { ready: ready ? arrayUnion(section) : arrayRemove(section) })
export function updateDetails(id: string, { fromDate, toDate, ...rest }: Pick<Activity, 'title' | 'typeId' | 'fromDate' | 'toDate' | 'place' | 'capacity' | 'driveUrl' | 'leads' | 'sections' | 'startTime' | 'endTime'>) {
  return change(id, { ...rest, fromDate: fromDay(fromDate), toDate: fromDay(toDate) })
}

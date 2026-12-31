import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where, type DocumentData, type Query } from 'firebase/firestore'
import { GROUP_ID, isCp, isManager, leadsUnits, type Session } from '../auth/model'
import type { CalendarEvent } from '../calendar/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'

type Active = Extract<Session, { status: 'active' }>

const path = `groups/${GROUP_ID}/calendarEvents`
/** An assistant receives what is addressed to the unit's chiefs. */
export const roleNames = (session: Active) => (leadsUnits(session) ? [...new Set(['unitLeader', session.access!.role])] : [session.access!.role])
export const newEventId = () => doc(collection(db, path)).id

const toEvent = (id: string, x: DocumentData): CalendarEvent => ({
  ...(x as CalendarEvent),
  id,
  fromDate: toDay(x.fromDate) ?? '',
  toDate: toDay(x.toDate) ?? '',
  until: toDay(x.until),
})

/** Follows several queries as one list, without repeats. */
export function watchMerged<T extends { id: string }>(queries: Query[], read: (id: string, x: DocumentData) => T, onList: (list: T[]) => void, onError: () => void) {
  if (queries.length === 0) {
    onList([])
    return () => {}
  }
  const parts = new Map<number, T[]>()
  const stops = queries.map((q, i) =>
    onSnapshot(
      q,
      (snapshot) => {
        parts.set(i, snapshot.docs.map((d) => read(d.id, d.data())))
        if (parts.size === queries.length) onList([...new Map([...parts.values()].flat().map((x) => [x.id, x])).values()])
      },
      onError,
    ),
  )
  return () => stops.forEach((stop) => stop())
}

/** Each query matches one way the rules let this person read an event. */
export function watchEvents(session: Active, onList: (list: CalendarEvent[]) => void, onError: () => void) {
  const all = collection(db, path)
  const access = session.access
  const queries: Query[] = isManager(session)
    ? [query(all)]
    : [
        query(all, where('everyone', '==', true)),
        query(all, where('unitIds', 'array-contains-any', access!.unitIds)),
        query(all, where('roles', 'array-contains-any', roleNames(session))),
        !isCp(session)
          ? query(all, where('unitId', 'in', access!.unitIds))
          : query(all, where('subUnitId', 'in', access!.subUnitIds)),
      ]
  return watchMerged(queries, toEvent, onList, onError)
}

export function saveEvent(uid: string, { id, fromDate, toDate, until, createdBy, ...rest }: CalendarEvent) {
  return setDoc(doc(db, path, id), {
    ...rest,
    title: rest.title.trim(),
    fromDate: fromDay(fromDate),
    toDate: fromDay(toDate),
    until: rest.repeat === 'none' ? null : fromDay(until),
    createdBy: createdBy || uid,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })
}

export const removeEvent = (id: string) => deleteDoc(doc(db, path, id))

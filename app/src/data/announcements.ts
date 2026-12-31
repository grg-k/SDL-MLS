import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, where, type DocumentData, type Query } from 'firebase/firestore'
import { GROUP_ID, isCp, isManager, type Role, type Session } from '../auth/model'
import type { Audience } from '../calendar/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'
import { roleNames, watchMerged } from './calendar'

type Active = Extract<Session, { status: 'active' }>

export const PRIORITIES = ['normal', 'important', 'urgent'] as const
export type Priority = (typeof PRIORITIES)[number]

export interface Announcement extends Audience {
  id: string
  title: string
  message: string
  priority: Priority
  category: string
  pinned: boolean
  needsAck: boolean
  /** An id in `pictures`, or empty. */
  picture: string
  link: string
  /** Milliseconds. */
  publishAt: number
  /** Addressed to the CP / Sizainiers of the chosen units: always so when a unit's chiefs write. */
  forCps?: boolean
  /** The last day it is shown. Without one it lasts a week. */
  expiresOn: string | null
  /** Who wrote it. Missing on those written before this was kept. */
  authorUid?: string
  authorName?: string
  authorRole?: Role
  /** A page of this site it asks the reader to go to, such as /attendance. */
  target?: string
}

const path = `groups/${GROUP_ID}/announcements`
export const newAnnouncementId = () => doc(collection(db, path)).id

const read = (id: string, x: DocumentData): Announcement => ({
  ...(x as Announcement),
  id,
  publishAt: x.publishAt?.toMillis() ?? Date.now(),
  expiresOn: toDay(x.expiresOn),
})

/** Oldest first. */
export const inOrder = (list: Announcement[]) => [...list].sort((a, b) => a.publishAt - b.publishAt)
/** The day this many days after it was published, as yyyy-mm-dd on this device's clock. */
export const dayAfter = (publishAt: number, days: number) => {
  const d = new Date(publishAt)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const lastDay = (a: Announcement) => a.expiresOn ?? dayAfter(a.publishAt, 7)
export const isCurrent = (a: Announcement, today: string, now = Date.now()) => a.publishAt <= now && lastDay(a) >= today

/** A manager sees all; others what is published and addressed to them. */
export function watchAnnouncements(session: Active, onList: (list: Announcement[]) => void, onError: () => void) {
  const all = collection(db, path)
  // A minute back, so that a device whose clock runs fast is not refused.
  const published = where('publishAt', '<=', Timestamp.fromMillis(Date.now() - 60_000))
  const access = session.access
  const queries: Query[] = isManager(session)
    ? [query(all)]
    : isCp(session)
      ? [query(all, where('forCps', '==', true), where('unitIds', 'array-contains-any', access!.unitIds), published)]
      : [
          query(all, where('everyone', '==', true), published),
          query(all, where('unitIds', 'array-contains-any', access!.unitIds), published),
          query(all, where('roles', 'array-contains-any', roleNames(session)), published),
        ]
  return watchMerged(queries, read, (list) => onList(inOrder(list)), onError)
}

export async function saveAnnouncement(uid: string, { id, publishAt, expiresOn, ...rest }: Announcement) {
  // A new one is signed with the writer's name, which the rules compare with their account.
  if (rest.authorUid === uid && !rest.authorName) rest.authorName = (await getDoc(doc(db, 'users', uid))).data()!.displayName as string
  return setDoc(doc(db, path, id), {
    ...rest,
    title: rest.title.trim(),
    message: rest.message.trim(),
    publishAt: Timestamp.fromMillis(publishAt),
    expiresOn: fromDay(expiresOn),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })
}

export const removeAnnouncement = (id: string) => deleteDoc(doc(db, path, id))
export const acknowledge = (id: string, uid: string) => setDoc(doc(db, path, id, 'acks', uid), { at: serverTimestamp() })
export const hasAcknowledged = async (id: string, uid: string) => (await getDoc(doc(db, path, id, 'acks', uid))).exists()
export const countAcks = async (id: string) => (await getDocs(collection(db, path, id, 'acks'))).size

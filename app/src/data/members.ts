import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { GROUP_ID, isManager, leadsUnits, type Session } from '../auth/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'
import type { Member } from '../members/model'

const group = `groups/${GROUP_ID}`
const members = () => collection(db, `${group}/members`)

function toMember(id: string, data: DocumentData): Member {
  return {
    id,
    firstName: data.firstName,
    lastName: data.lastName,
    unitId: data.unitId,
    subUnitId: data.subUnitId,
    active: data.active,
    joinedAt: toDay(data.joinedAt),
    archived: !data.active,
    lastTransferId: data.lastTransferId,
  }
}

/** Each query is limited to the person's own scope, otherwise the rules refuse it. */
export async function loadMembers(session: Extract<Session, { status: 'active' }>): Promise<Member[]> {
  const access = session.access
  const queries = isManager(session)
    ? [members()]
    : leadsUnits(session)
      ? access!.unitIds.map((id) => query(members(), where('unitId', '==', id)))
      : access!.subUnitIds.map((id) => query(members(), where('subUnitId', '==', id)))
  const snapshots = await Promise.all(queries.map((q) => getDocs(q)))
  return snapshots
    .flatMap((s) => s.docs.map((d) => toMember(d.id, d.data())))
    .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
}

/** Counted on the server, so it costs about one read instead of one per member. */
export async function countActiveMembers(session: Extract<Session, { status: 'active' }>, unitId: string): Promise<number> {
  const access = session.access
  const active = where('active', '==', true)
  const queries = isManager(session)
    ? [query(members(), active, ...(unitId ? [where('unitId', '==', unitId)] : []))]
    : leadsUnits(session)
      ? access!.unitIds.filter((id) => !unitId || id === unitId).map((id) => query(members(), where('unitId', '==', id), active))
      : access!.subUnitIds.map((id) => query(members(), where('subUnitId', '==', id), active))
  const counts = await Promise.all(queries.map((q) => getCountFromServer(q)))
  return counts.reduce((sum, c) => sum + c.data().count, 0)
}

export async function loadMember(id: string): Promise<Member | null> {
  const snapshot = await getDoc(doc(members(), id))
  return snapshot.exists() ? toMember(id, snapshot.data()) : null
}

export type MemberFields = Pick<Member, 'firstName' | 'lastName' | 'unitId' | 'subUnitId' | 'joinedAt' | 'active'>

function document(uid: string, m: MemberFields, lastTransferId: string | null) {
  return {
    firstName: m.firstName.trim(),
    lastName: m.lastName.trim(),
    unitId: m.unitId,
    subUnitId: m.subUnitId,
    active: m.active,
    joinedAt: fromDay(m.joinedAt),
    archivedAt: m.active ? null : serverTimestamp(),
    lastTransferId,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  }
}

export async function createMembers(uid: string, list: Omit<MemberFields, 'active'>[]) {
  // One batch per placement: the rules may only look up a limited number of units per batch.
  const byPlacement = new Map<string, Omit<MemberFields, 'active'>[]>()
  for (const m of list) {
    const key = `${m.unitId}/${m.subUnitId ?? ''}`
    byPlacement.set(key, [...(byPlacement.get(key) ?? []), m])
  }
  for (const group_ of byPlacement.values()) {
    for (let i = 0; i < group_.length; i += 200) {
      const batch = writeBatch(db)
      for (const m of group_.slice(i, i + 200)) batch.set(doc(members()), document(uid, { ...m, active: true }, null))
      await batch.commit()
    }
  }
}

/** Saves changes; a new unit or sub-unit also records the move, with the same member id. */
export async function updateMember(uid: string, before: Member, after: MemberFields) {
  const moved = before.unitId !== after.unitId || before.subUnitId !== after.subUnitId
  const batch = writeBatch(db)
  let transferId = before.lastTransferId
  if (moved) {
    const entry = doc(collection(db, `${group}/memberTransfers`))
    transferId = entry.id
    batch.set(entry, {
      memberId: before.id,
      fromUnitId: before.unitId,
      fromSubUnitId: before.subUnitId,
      toUnitId: after.unitId,
      toSubUnitId: after.subUnitId,
      date: serverTimestamp(),
      actorUid: uid,
    })
  }
  batch.set(doc(members(), before.id), document(uid, after, transferId))
  await batch.commit()
}

export interface Transfer {
  id: string
  fromUnitId: string
  fromSubUnitId: string | null
  toUnitId: string
  toSubUnitId: string | null
  date: Date | null
}

export async function loadTransfers(memberId: string): Promise<Transfer[]> {
  const snapshot = await getDocs(query(collection(db, `${group}/memberTransfers`), where('memberId', '==', memberId)))
  return snapshot.docs
    .map((d) => ({ ...(d.data() as Omit<Transfer, 'id' | 'date'>), id: d.id, date: d.data().date?.toDate() ?? null }))
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))
}

export async function loadNotes(memberId: string): Promise<string> {
  return (await getDoc(doc(db, `${group}/memberDetails/${memberId}`))).data()?.notes ?? ''
}

export const saveNotes = (uid: string, memberId: string, notes: string) =>
  setDoc(doc(db, `${group}/memberDetails/${memberId}`), { notes, updatedBy: uid, updatedAt: serverTimestamp() })

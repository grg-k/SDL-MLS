import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type DocumentData,
  type QueryConstraint,
} from 'firebase/firestore'
import { readEntry, type Entry, type Sheet } from '../attendance/model'
import { GROUP_ID, isManager, leadsUnits, type Session } from '../auth/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'

const sessions = () => collection(db, `groups/${GROUP_ID}/sessions`)

function toSheet(id: string, data: DocumentData): Sheet {
  return {
    id,
    title: data.title,
    date: toDay(data.date) ?? '',
    type: data.type,
    unitId: data.unitId,
    subUnitId: data.subUnitId,
    state: data.state,
    records: Object.fromEntries(Object.entries(data.records ?? {}).map(([k, v]) => [k, readEntry(v)])),
    updatedAt: data.updatedAt?.toMillis() ?? 0,
    activityId: data.activityId ?? null,
  }
}

/** Sheets from a given day, limited to the person's own scope as the rules require. Newest first. */
export async function loadSheets(session: Extract<Session, { status: 'active' }>, since: string): Promise<Sheet[]> {
  const access = session.access
  const recent: QueryConstraint = where('date', '>=', fromDay(since))
  const queries = isManager(session)
    ? [query(sessions(), recent)]
    : leadsUnits(session)
      ? access!.unitIds.map((id) => query(sessions(), where('unitId', '==', id), recent))
      : access!.subUnitIds.map((id) => query(sessions(), where('subUnitId', '==', id), recent))
  const snapshots = await Promise.all(queries.map((q) => getDocs(q)))
  return snapshots.flatMap((s) => s.docs.map((d) => toSheet(d.id, d.data()))).sort((a, b) => b.date.localeCompare(a.date))
}

export async function loadSheet(id: string): Promise<Sheet | null> {
  const snapshot = await getDoc(doc(sessions(), id))
  return snapshot.exists() ? toSheet(id, snapshot.data()) : null
}

export async function createSheet(
  uid: string,
  sheet: Pick<Sheet, 'title' | 'date' | 'type' | 'unitId' | 'subUnitId' | 'records' | 'activityId'>,
): Promise<string> {
  const ref = doc(sessions())
  await setDoc(ref, {
    ...sheet,
    title: sheet.title.trim(),
    date: fromDay(sheet.date),
    state: 'draft',
    rosterIds: Object.keys(sheet.records),
    createdBy: uid,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

export class SheetConflict extends Error {}

/** Refuses to overwrite a sheet that someone else saved since it was opened. */
async function change(uid: string, sheet: Sheet, fields: Record<string, unknown>) {
  const ref = doc(sessions(), sheet.id)
  await runTransaction(db, async (t) => {
    const current = await t.get(ref)
    if ((current.data()?.updatedAt?.toMillis() ?? 0) !== sheet.updatedAt) throw new SheetConflict()
    t.update(ref, { ...fields, updatedBy: uid, updatedAt: serverTimestamp() })
  })
}

export const saveSheet = (uid: string, sheet: Sheet, records: Record<string, Entry>, state: Sheet['state']) =>
  change(uid, sheet, { records, rosterIds: Object.keys(records), state })

export const reopenSheet = (uid: string, sheet: Sheet) => change(uid, sheet, { state: 'draft' })

export const deleteSheet = (id: string) => deleteDoc(doc(sessions(), id))

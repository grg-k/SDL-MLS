import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'

export interface AuditEntry {
  id: string
  actorUid: string
  action: string
  entityId: string
  date: Date | null
}

const audit = () => collection(db, `groups/${GROUP_ID}/audit`)

export async function loadAudit(): Promise<AuditEntry[]> {
  const snapshot = await getDocs(query(audit(), orderBy('timestamp', 'desc'), limit(100)))
  return snapshot.docs.map((d) => ({
    id: d.id,
    actorUid: d.data().actorUid,
    action: d.data().action,
    entityId: d.data().entityId,
    date: d.data().timestamp?.toDate() ?? null,
  }))
}

/** Names of accounts, so the log reads as people rather than ids. */
export async function loadUserNames(): Promise<Record<string, string>> {
  const snapshot = await getDocs(collection(db, 'users'))
  return Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data().displayName as string]))
}

/** Written before the file is made, so that taking a copy of everything leaves a trace. */
export const logBackup = (uid: string) =>
  setDoc(doc(audit()), { actorUid: uid, action: 'backup.export', entityType: 'backup', entityId: uid, timestamp: serverTimestamp() })

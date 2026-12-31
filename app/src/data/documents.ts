import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import type { DocumentCategory, Section } from '../activities/model'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'

/** A link to a file or folder in Google Drive; the file itself stays there. */
export interface DriveDocument {
  id: string
  title: string
  url: string
  category: DocumentCategory
  section: Section | null
  note: string
  /** Linked from an earlier activity: the same Drive file, not a new copy. */
  reused?: boolean
}

const documents = (activityId: string) => collection(db, `groups/${GROUP_ID}/activities/${activityId}/documents`)

export const watchDocuments = (activityId: string, onList: (list: DriveDocument[]) => void, onError: () => void) =>
  onSnapshot(
    documents(activityId),
    (s) => onList(s.docs.map((d) => ({ ...(d.data() as Omit<DriveDocument, 'id'>), id: d.id })).sort((a, b) => a.title.localeCompare(b.title))),
    onError,
  )

export function saveDocument(uid: string, activityId: string, { id, ...d }: Omit<DriveDocument, 'id'> & { id?: string }) {
  return setDoc(id ? doc(documents(activityId), id) : doc(documents(activityId)), {
    title: d.title.trim(),
    url: d.url.trim(),
    category: d.category,
    section: d.section,
    note: d.note.trim(),
    reused: d.reused ?? false,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })
}

export const removeDocument = (activityId: string, id: string) => deleteDoc(doc(documents(activityId), id))

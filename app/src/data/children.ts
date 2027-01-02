// The records kept under one activity, and the owner's types and templates.
import {
  collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import type { ActivityType } from '../activities/model'
import type { BudgetLine, Meal, ProgrammeEntry } from '../activities/plan'
import { GROUP_ID, type Session } from '../auth/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'
import type { DriveDocument } from './documents'

const group = `groups/${GROUP_ID}`

export interface Task {
  id: string
  title: string
  assigneeUid: string | null
  assigneeName: string
  /** YYYY-MM-DD */
  deadline: string | null
  done: boolean
  section: string | null
}

export interface Bilan {
  feedback: string
  worked: string
  problems: string
  recommendations: string
}

export interface Kinds {
  programme: ProgrammeEntry
  budget: BudgetLine
  meals: Meal
  tasks: Task
  documents: DriveDocument
}
export type Kind = keyof Kinds

const path = (activityId: string, kind: string) => `${group}/activities/${activityId}/${kind}`

function read<K extends Kind>(kind: K, id: string, x: DocumentData): Kinds[K] {
  const base = { ...x, id } as DocumentData
  // The rules cannot check each element of a list, so anything malformed is left out.
  if (kind === 'programme') {
    base.equipment = ((x.equipment as ProgrammeEntry['equipment']) ?? []).filter((n) => typeof n?.what === 'string' && typeof n.quantity === 'number')
    base.documentIds = x.documentIds ?? []
  }
  if (kind === 'meals') base.ingredients = ((x.ingredients as Meal['ingredients']) ?? []).filter((i) => typeof i?.name === 'string' && typeof i.perPerson === 'number' && typeof i.unitCost === 'number')
  if (kind === 'tasks') base.deadline = toDay(x.deadline)
  return base as Kinds[K]
}

/** What is stored: the id stays out, dates become timestamps. */
function stored<K extends Kind>(kind: K, uid: string, value: Omit<Kinds[K], 'id'> & { id?: string }) {
  const { id: _, ...rest } = value as DocumentData
  if (kind === 'tasks') rest.deadline = fromDay(rest.deadline)
  return { ...rest, updatedBy: uid, updatedAt: serverTimestamp() }
}

export const watchRecords = <K extends Kind>(activityId: string, kind: K, onList: (list: Kinds[K][]) => void, onError: () => void) =>
  onSnapshot(collection(db, path(activityId, kind)), (s) => onList(s.docs.map((d) => read(kind, d.id, d.data()))), onError)

export async function loadRecords<K extends Kind>(activityId: string, kind: K): Promise<Kinds[K][]> {
  return (await getDocs(collection(db, path(activityId, kind)))).docs.map((d) => read(kind, d.id, d.data()))
}

export function saveRecord<K extends Kind>(uid: string, activityId: string, kind: K, value: Omit<Kinds[K], 'id'> & { id?: string }) {
  const all = collection(db, path(activityId, kind))
  return setDoc(value.id ? doc(all, value.id) : doc(all), stored(kind, uid, value))
}

export const removeRecord = (activityId: string, kind: Kind, id: string) => deleteDoc(doc(db, path(activityId, kind), id))

/** New copies under another activity. */
export async function addRecords<K extends Kind>(uid: string, activityId: string, kind: K, values: (Omit<Kinds[K], 'id'> & { id?: string })[]) {
  for (let i = 0; i < values.length; i += 200) {
    const batch = writeBatch(db)
    for (const v of values.slice(i, i + 200)) {
      const all = collection(db, path(activityId, kind))
      batch.set(v.id ? doc(all, v.id) : doc(all), stored(kind, uid, v))
    }
    await batch.commit()
  }
}

export const setTaskDone = (uid: string, activityId: string, id: string, done: boolean) =>
  updateDoc(doc(db, path(activityId, 'tasks'), id), { done, updatedBy: uid, updatedAt: serverTimestamp() })

/** This person's unfinished tasks, whichever activity they belong to. */
export async function loadMyTasks(uid: string): Promise<(Task & { activityId: string })[]> {
  const snapshot = await getDocs(query(collectionGroup(db, 'tasks'), where('assigneeUid', '==', uid)))
  return snapshot.docs
    .map((d) => ({ ...read('tasks', d.id, d.data()), activityId: d.ref.parent.parent!.id }))
    .filter((t) => !t.done)
    .sort((a, b) => (a.deadline ?? '9').localeCompare(b.deadline ?? '9'))
}

export async function loadBilan(activityId: string): Promise<Bilan | null> {
  const x = (await getDoc(doc(db, path(activityId, 'review'), 'bilan'))).data()
  return x ? { feedback: x.feedback, worked: x.worked, problems: x.problems, recommendations: x.recommendations } : null
}
export const saveBilan = (uid: string, activityId: string, b: Bilan) =>
  setDoc(doc(db, path(activityId, 'review'), 'bilan'), { ...b, updatedBy: uid, updatedAt: serverTimestamp() })

export async function loadTypes(): Promise<ActivityType[]> {
  return (await getDocs(collection(db, `${group}/activityTypes`))).docs.map((d) => ({ ...(d.data() as Omit<ActivityType, 'id'>), id: d.id }))
}
export function saveType({ id, ...type }: Omit<ActivityType, 'id'> & { id?: string }) {
  const all = collection(db, `${group}/activityTypes`)
  return setDoc(id ? doc(all, id) : doc(all), type)
}

/** Everything that can be carried to a new activity. */
export interface Content {
  lines: { itemId: string | null; what: string; quantity: number }[]
  programme: ProgrammeEntry[]
  budget: BudgetLine[]
  meals: Meal[]
  documents: DriveDocument[]
  /** Deadlines as days from the start of the activity. */
  tasks: { title: string; section: string | null; offset: number | null }[]
}

export interface Template {
  id: string
  name: string
  typeId: string
  content: Content
}

export async function loadTemplates(): Promise<Template[]> {
  return (await getDocs(collection(db, `${group}/activityTemplates`))).docs
    .map((d) => ({ ...(d.data() as Omit<Template, 'id'>), id: d.id }))
    .sort((a, b) => a.name.localeCompare(b.name))
}
export const saveTemplate = (uid: string, name: string, typeId: string, content: Content) =>
  setDoc(doc(collection(db, `${group}/activityTemplates`)), { name: name.trim(), typeId, content, updatedBy: uid, updatedAt: serverTimestamp() })
export const removeTemplate = (id: string) => deleteDoc(doc(db, `${group}/activityTemplates`, id))

export interface Person {
  uid: string
  name: string
  unitIds: string[]
}

export async function loadDirectory(): Promise<Person[]> {
  return (await getDocs(collection(db, `${group}/directory`))).docs
    .map((d) => ({ uid: d.id, name: d.data().name as string, unitIds: (d.data().unitIds ?? []) as string[] }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Each leader keeps their own entry up to date; nothing else depends on it. */
export async function publishMe(session: Extract<Session, { status: 'active' }>) {
  const uid = session.identity.uid
  const ref = doc(db, `${group}/directory`, uid)
  const [user, listed] = await Promise.all([getDoc(doc(db, 'users', uid)), getDoc(ref)])
  const name = user.data()?.displayName
  if (!name) return
  const unitIds = session.isOwner ? [] : (session.access?.unitIds ?? [])
  const current = listed.data()
  if (current?.name === name && JSON.stringify(current?.unitIds) === JSON.stringify(unitIds)) return
  await setDoc(ref, { name, unitIds, updatedAt: serverTimestamp() })
}

import { doc, onSnapshot, serverTimestamp, writeBatch, type DocumentData } from 'firebase/firestore'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'

/**
 * A réunion's file, in two parts: the plan (reminders and timing), which a CP reads too,
 * and the rest (story, games, material), which stays with the Unité's chiefs.
 */
export interface Step {
  time: string
  what: string
}
export interface Game {
  title: string
  type: string
  aim: string
  rules: string
  material: string
  lead: string
}
export interface Material {
  what: string
  quantity: string
  where: string
  price: string
}
export interface Plan {
  reminders: string
  programme: Step[]
}
export interface Play {
  story: string
  games: Game[]
  materials: Material[]
}

const at = (activityId: string, part: 'plan' | 'games') => doc(db, `groups/${GROUP_ID}/activities/${activityId}/file/${part}`)

// The rules cannot check each line, so anything malformed reads as empty.
const text = (value: unknown) => (typeof value === 'string' ? value : '')
const rows = <T>(value: unknown, keys: (keyof T & string)[]) =>
  (Array.isArray(value) ? value : []).map((row: DocumentData) => Object.fromEntries(keys.map((k) => [k, text(row?.[k])])) as T)

export const watchPlan = (id: string, on: (plan: Plan) => void, onError: () => void) =>
  onSnapshot(at(id, 'plan'), (d) => on({ reminders: text(d.data()?.reminders), programme: rows<Step>(d.data()?.programme, ['time', 'what']) }), onError)

export const watchPlay = (id: string, on: (play: Play) => void, onError: () => void) =>
  onSnapshot(
    at(id, 'games'),
    (d) =>
      on({
        story: text(d.data()?.story),
        games: rows<Game>(d.data()?.games, ['title', 'type', 'aim', 'rules', 'material', 'lead']),
        materials: rows<Material>(d.data()?.materials, ['what', 'quantity', 'where', 'price']),
      }),
    onError,
  )

/** A line left empty is not kept. */
const filled = <T extends object>(list: T[]) => list.filter((row) => Object.values(row).some((v) => String(v).trim()))

export function saveMeetingFile(uid: string, id: string, plan: Plan, play: Play) {
  const stamp = { updatedBy: uid, updatedAt: serverTimestamp() }
  return writeBatch(db)
    .set(at(id, 'plan'), { ...plan, programme: filled(plan.programme), ...stamp })
    .set(at(id, 'games'), { ...play, games: filled(play.games), materials: filled(play.materials), ...stamp })
    .commit()
}

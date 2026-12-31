import { ACTIVITY_TYPES, findType } from '../activities/model'
import { addDays, dayCount } from '../activities/plan'
import { createActivity, newActivityId, type Activity } from './activities'
import { addRecords, loadRecords, type Content } from './children'

export const PARTS = ['lines', 'programme', 'budget', 'meals', 'documents', 'tasks'] as const
export type Part = (typeof PARTS)[number]

/**
 * What an activity offers to a new one. Actual spending, payments, attendance,
 * registrations, consent, loans, consumption and ticked tasks never travel.
 */
export async function readContent(source: Activity, parts: readonly Part[]): Promise<Content> {
  // What this person may not read (a group activity's budget, for a unit leader) is left out.
  const unlessRefused = (error: { code?: string }) => {
    if (error.code === 'permission-denied') return []
    throw error
  }
  const want = <T>(part: Part, load: () => Promise<T[]>) => (parts.includes(part) ? load().catch(unlessRefused) : Promise.resolve([] as T[]))
  const [programme, budget, meals, documents, tasks] = await Promise.all([
    want('programme', () => loadRecords(source.id, 'programme')),
    want('budget', () => loadRecords(source.id, 'budget')),
    want('meals', () => loadRecords(source.id, 'meals')),
    want('documents', () => loadRecords(source.id, 'documents')),
    want('tasks', () => loadRecords(source.id, 'tasks')),
  ])
  return {
    lines: parts.includes('lines') ? source.lines.map(({ itemId, what, quantity }) => ({ itemId, what, quantity })) : [],
    programme: programme.map((e) => ({
      id: e.id, day: e.day, start: e.start, end: e.end, typeId: e.typeId, title: e.title, description: e.description,
      // Who leads changes from one year to the next.
      leads: '', place: e.place, equipment: e.equipment, documentIds: parts.includes('documents') ? e.documentIds : [], notes: e.notes,
    })),
    budget: budget.map((l) => ({
      id: l.id, kind: l.kind, categoryId: l.categoryId, description: l.description, currency: l.currency,
      estimated: l.estimated, actual: null, responsible: '', docUrl: l.docUrl,
    })),
    meals: meals.map((m) => ({ id: m.id, day: m.day, mealType: m.mealType, dish: m.dish, people: m.people, ingredients: m.ingredients })),
    documents: documents.map((d) => ({ id: d.id, title: d.title, url: d.url, category: d.category, section: d.section, note: d.note, reused: true })),
    tasks: tasks.map((t) => ({ title: t.title, section: t.section, offset: t.deadline ? dayCount(source.fromDate, t.deadline) - 1 : null })),
  }
}

export interface NewFrom {
  title: string
  typeId: string
  unitId: string | null
  subUnitId: string | null
  fromDate: string
  toDate: string
  sections: Activity['sections']
  place: string
  sourceId: string | null
}

export function blankActivity(uid: string, from: NewFrom, lines: Content['lines'] = []): Activity {
  return {
    ...from,
    id: newActivityId(),
    lines: lines.slice(0, 40).map((l, i) => ({ ...l, key: `${newActivityId().slice(0, 6)}${i}` })),
    state: 'preparation',
    ready: [],
    driveUrl: '',
    leads: '',
    archived: false,
    capacity: null,
    count: 0,
    lastMember: null,
    createdBy: uid,
  }
}

/** Creates the activity, then its content. Days beyond a shorter activity land on the last day. */
export async function createFrom(uid: string, from: NewFrom, content: Content | null) {
  const activity = blankActivity(uid, from, content?.lines)
  await createActivity(activity)
  if (content) {
    const last = dayCount(from.fromDate, from.toDate) - 1
    const fit = <T extends { day: number }>(list: T[]) => list.map((x) => ({ ...x, day: Math.min(x.day, last) }))
    await addRecords(uid, activity.id, 'documents', content.documents)
    await addRecords(uid, activity.id, 'programme', fit(content.programme))
    await addRecords(uid, activity.id, 'budget', content.budget)
    await addRecords(uid, activity.id, 'meals', fit(content.meals))
    await addRecords(
      uid,
      activity.id,
      'tasks',
      content.tasks.map((t) => ({
        title: t.title, section: t.section, assigneeUid: null, assigneeName: '', done: false,
        deadline: t.offset === null ? null : addDays(from.fromDate, t.offset),
      })),
    )
  }
  return activity.id
}

export const defaultSections = (typeId: string) => findType(ACTIVITY_TYPES, typeId).sections

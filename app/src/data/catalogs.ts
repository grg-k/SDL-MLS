import { collection, doc, getDocs, setDoc, writeBatch } from 'firebase/firestore'
import { GROUP_ID } from '../auth/model'
import type { Bilingual } from '../config/schema'
import starter from '../config/starterCatalogs.json'
import { db } from '../firebase/app'

export const CATALOG_IDS = ['inventoryCategories', 'absenceReasons', 'eventTypes', 'milestones', 'badges', 'activityCategories', 'expenseCategories', 'programmeTypes', 'mealTypes'] as const
export type CatalogId = (typeof CATALOG_IDS)[number]

export interface Entry {
  id: string
  label: Bilingual
  applicableUnitTypes: string[]
  order: number
  active: boolean
}

const entries = (catalog: CatalogId) => collection(db, `groups/${GROUP_ID}/catalogs/${catalog}/entries`)

export async function loadEntries(catalog: CatalogId): Promise<Entry[]> {
  const snapshot = await getDocs(entries(catalog))
  return snapshot.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id })).sort((a, b) => a.order - b.order)
}

export async function saveEntry(catalog: CatalogId, { id, ...entry }: Omit<Entry, 'id'> & { id?: string }) {
  await setDoc(id ? doc(entries(catalog), id) : doc(entries(catalog)), entry)
}

export async function loadStarterEntries(catalog: CatalogId) {
  const batch = writeBatch(db)
  starter[catalog].forEach(([fr, en], order) =>
    // Fixed ids, so loading twice does not double the list.
    batch.set(doc(entries(catalog), `starter-${order}`), { label: { fr, en }, applicableUnitTypes: [], order, active: true }),
  )
  await batch.commit()
}

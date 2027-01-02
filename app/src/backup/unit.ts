import { collection, doc, getDoc, getDocs, query, Timestamp, where, type DocumentData, type Firestore, type Query } from 'firebase/firestore'
import { encode, FORMAT, VERSION, type Backup, type Documents } from './format'

const G = 'groups/mls'

/**
 * One Chef or Assistant d'unité's own records, private notes included. Nothing of another
 * unit: each query below is one the rules allow for that unit.
 */
export async function exportUnitBackup(db: Firestore, unitIds: string[], now = new Date()): Promise<Backup> {
  const documents: Documents = {}
  const add = (d: { ref: { path: string }; data: () => DocumentData | undefined }) => {
    const data = d.data()
    if (data) documents[d.ref.path] = encode(data) as Record<string, unknown>
  }
  const list = async (q: Query) => {
    const found = (await getDocs(q)).docs
    found.forEach(add)
    return found
  }
  const one = async (path: string) => {
    const found = await getDoc(doc(db, path))
    if (found.exists()) add(found)
    return found
  }
  const all = (path: string) => collection(db, `${G}/${path}`)

  for (const unit of unitIds) {
    await one(`${G}/units/${unit}`)
    await list(query(all('subUnits'), where('unitId', '==', unit)))
    for (const m of await list(query(all('members'), where('unitId', '==', unit)))) {
      await Promise.all([
        one(`${G}/memberDetails/${m.id}`),
        one(`${G}/progression/${m.id}`),
        list(query(all('memberTransfers'), where('memberId', '==', m.id))),
      ])
    }
    await list(query(all('sessions'), where('unitId', '==', unit)))
    await list(query(all(`units/${unit}/objectives`)))
    await list(query(all('calendarEvents'), where('unitId', '==', unit)))
    await list(query(all('announcements'), where('unitIds', 'array-contains', unit), where('publishAt', '<=', Timestamp.fromMillis(now.getTime() - 60_000))))
    await list(query(all('needs'), where('borrowerUnitId', '==', unit)))
    await list(query(all('loans'), where('borrowerUnitId', '==', unit)))
    await list(query(all('loans'), where('lenderUnitIds', 'array-contains', unit)))

    for (const item of await list(query(all('inventory'), where('unitIds', 'array-contains', unit)))) {
      await Promise.all([
        list(query(all(`inventory/${item.id}/moves`))),
        list(query(all(`inventory/${item.id}/checks`))),
        one(`${G}/inventory/${item.id}/photo/main`),
        one(`${G}/inventory/${item.id}/calendar/days`),
      ])
    }

    // The unit's activities with all their parts, and its members' places in the group's.
    const activities = [
      ...(await list(query(all('activities'), where('unitId', '==', unit)))),
      ...(await getDocs(query(all('activities'), where('unitId', '==', null)))).docs,
    ]
    for (const a of activities) {
      const own = a.data().unitId === unit
      const under = (name: string) => all(`activities/${a.id}/${name}`)
      if (own) {
        for (const name of ['documents', 'programme', 'budget', 'meals', 'tasks', 'review', 'file']) await list(query(under(name)))
      }
      await list(query(under('registrations'), where('unitId', '==', unit)))
      for (const fee of await list(query(under('private'), where('unitId', '==', unit)))) {
        await list(query(under(`private/${fee.id}/payments`)))
      }
    }
  }
  return { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), documents }
}

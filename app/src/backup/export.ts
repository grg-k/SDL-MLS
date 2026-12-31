import { collection, doc, getDoc, getDocs, type Firestore } from 'firebase/firestore'
import { COLLECTIONS, encode, FORMAT, SINGLES, VERSION, type Backup, type Documents } from './format'

const ONLY_CHILD: Record<string, string> = { photo: 'main', calendar: 'days' }

/** Leaders' private notes on members, which the Chef de Groupe may not read. */
const PRIVATE = 'groups/mls/memberDetails'

/** The whole group, as the Chef de Groupe downloads it. */
export async function exportBackup(db: Firestore, now = new Date()): Promise<Backup> {
  const documents: Documents = {}
  const add = (path: string, data: unknown) => {
    documents[path] = encode(data) as Record<string, unknown>
  }
  for (const path of SINGLES) {
    const found = await getDoc(doc(db, path))
    if (found.exists()) add(path, found.data())
  }
  /** Document ids already read, by collection pattern, so that `*` can be filled in. */
  const read = new Map<string, string[]>()
  for (const pattern of COLLECTIONS.filter((c) => c !== PRIVATE)) {
    const star = pattern.lastIndexOf('/*/')
    const paths =
      star < 0
        ? [pattern]
        : (read.get(pattern.slice(0, star)) ?? []).map((parent) => `${parent}${pattern.slice(star + 2)}`)
    const found: string[] = []
    // A few at a time: fast enough, and gentle with the connection.
    for (let i = 0; i < paths.length; i += 10) {
      // An item's photo and calendar are single documents, which the rules let be opened but not listed.
      const only = ONLY_CHILD[pattern.split('/').at(-1)!]
      const reads = paths.slice(i, i + 10).map(async (p) =>
        only ? [await getDoc(doc(db, p, only))].filter((d) => d.exists()) : (await getDocs(collection(db, p))).docs,
      )
      for (const d of (await Promise.all(reads)).flat()) {
        add(d.ref.path, d.data())
        found.push(d.ref.path)
      }
    }
    read.set(pattern, found)
  }
  return { format: FORMAT, version: VERSION, exportedAt: now.toISOString(), documents }
}

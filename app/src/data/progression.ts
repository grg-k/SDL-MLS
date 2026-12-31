import { collection, doc, getDoc, getDocs, runTransaction, serverTimestamp, type DocumentData } from 'firebase/firestore'
import { GROUP_ID, isManager, type Session } from '../auth/model'
import { db } from '../firebase/app'
import { fromDay, toDay } from '../members/day'
import { emptyProgress, PROGRESS_CATALOGS, type Award, type Progress, type ProgressCatalog } from '../progression/model'

const records = () => collection(db, `groups/${GROUP_ID}/progression`)

/** The rules check only the entry being written, so anything unexpected is left out. */
function toProgress(data: DocumentData | undefined): Progress {
  const progress = emptyProgress()
  for (const catalog of PROGRESS_CATALOGS) {
    for (const [id, x] of Object.entries((data?.[catalog] ?? {}) as Record<string, DocumentData>)) {
      if (x?.status !== 'inProgress' && x?.status !== 'awarded') continue
      progress[catalog][id] = { status: x.status, awardDate: toDay(x.awardDate), unitId: x.unitId, subUnitId: x.subUnitId }
    }
  }
  return progress
}

export async function loadProgress(memberId: string): Promise<Progress> {
  return toProgress((await getDoc(doc(records(), memberId))).data())
}

/** By member id. A manager lists everything; others may only open their own members one by one. */
export async function loadAllProgress(session: Extract<Session, { status: 'active' }>, memberIds: string[]): Promise<Record<string, Progress>> {
  if (isManager(session)) {
    const snapshot = await getDocs(records())
    return Object.fromEntries(snapshot.docs.map((d) => [d.id, toProgress(d.data())]))
  }
  return Object.fromEntries(await Promise.all(memberIds.map(async (id) => [id, await loadProgress(id)] as const)))
}

/** Records, changes or (with no award) removes one milestone or badge of one member. */
export async function setAward(
  uid: string,
  member: { id: string; unitId: string; subUnitId: string | null },
  catalog: ProgressCatalog,
  entryId: string,
  award: Pick<Award, 'status' | 'awardDate'> | null,
) {
  const ref = doc(records(), member.id)
  await runTransaction(db, async (t) => {
    const current = (await t.get(ref)).data()
    const next = { milestones: { ...current?.milestones }, badges: { ...current?.badges } }
    if (award) {
      next[catalog][entryId] = {
        status: award.status,
        awardDate: award.status === 'awarded' ? fromDay(award.awardDate) : null,
        unitId: member.unitId,
        subUnitId: member.subUnitId,
        by: uid,
        at: serverTimestamp(),
      }
    } else delete next[catalog][entryId]
    t.set(ref, { ...next, lastCatalog: catalog, lastEntry: entryId, updatedBy: uid, updatedAt: serverTimestamp() })
  })
}

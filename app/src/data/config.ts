import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore'
import { resolveConfig } from '../config/config'
import { siteConfigSchema, type SiteConfig } from '../config/schema'
import { db } from '../firebase/app'

const draftRef = () => doc(db, 'platformConfigDrafts', 'current')

export interface Draft {
  configuration: SiteConfig
  baseRevision: string | null
}

export async function loadDraft(): Promise<Draft | null> {
  const data = (await getDoc(draftRef())).data()
  return data ? { configuration: resolveConfig(data.configuration), baseRevision: data.baseRevision } : null
}

export async function saveDraft(uid: string, { configuration, baseRevision }: Draft) {
  await setDoc(draftRef(), {
    configuration: siteConfigSchema.parse(configuration),
    baseRevision,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  })
}

export const discardDraft = () => deleteDoc(draftRef())

/**
 * Publishes as a new revision. `previous` is the revision the publisher started
 * from: the rules refuse the write if something else was published since.
 */
export async function publishConfig(uid: string, configuration: SiteConfig, previous: string | null) {
  const c = siteConfigSchema.parse(configuration)
  const version = doc(collection(db, 'platformConfigVersions'))
  const batch = writeBatch(db)
  batch.set(version, { configuration: c, publishedBy: uid, publishedAt: serverTimestamp(), previousRevision: previous })
  batch.set(doc(db, 'platformConfig', 'runtime'), { configuration: c, revisionId: version.id, publishedAt: serverTimestamp() })
  batch.set(doc(db, 'platformConfig', 'public'), {
    brand: c.brand,
    appearance: c.appearance,
    revisionId: version.id,
    publishedAt: serverTimestamp(),
  })
  batch.delete(draftRef())
  await batch.commit()
}

export interface Version {
  id: string
  configuration: unknown
  publishedAt: Date | null
  previousRevision: string | null
}

export async function loadVersions(): Promise<Version[]> {
  const snapshot = await getDocs(query(collection(db, 'platformConfigVersions'), orderBy('publishedAt', 'desc')))
  return snapshot.docs.map((d) => ({
    id: d.id,
    configuration: d.data().configuration,
    publishedAt: d.data().publishedAt?.toDate() ?? null,
    previousRevision: d.data().previousRevision,
  }))
}

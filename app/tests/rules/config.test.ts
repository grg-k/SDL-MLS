import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'
import defaults from '../../src/config/defaults.json'
import { DEFAULT_HOME } from '../../src/config/schema'

let env: RulesTestEnvironment

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-mls',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  })
})
afterAll(() => env?.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'platformAccess/owner'), { role: 'platformOwner', enabled: true })
    for (const [uid, role] of [['chief', 'groupLeader'], ['unit', 'unitLeader']]) {
      await setDoc(doc(db, `groups/mls/access/${uid}`), { role, unitIds: [], subUnitIds: [], enabled: true })
    }
  })
})

const as = (uid: string, provider: 'password' | 'google.com' = 'password') =>
  env
    .authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: provider } })
    .firestore() as unknown as Firestore
const owner = () => as('owner', 'google.com')
const anonymous = () => env.unauthenticatedContext().firestore() as unknown as Firestore

const config = () => structuredClone(defaults) as any

function publish(db: Firestore, revision: string, previous: string | null, c = config(), uid = 'owner') {
  const batch = writeBatch(db)
  batch.set(doc(db, `platformConfigVersions/${revision}`), {
    configuration: c, publishedBy: uid, publishedAt: serverTimestamp(), previousRevision: previous,
  })
  batch.set(doc(db, 'platformConfig/runtime'), { configuration: c, revisionId: revision, publishedAt: serverTimestamp() })
  batch.set(doc(db, 'platformConfig/public'), { brand: c.brand, appearance: c.appearance, revisionId: revision, publishedAt: serverTimestamp() })
  return batch.commit()
}

describe('publishing', () => {
  it('works for the owner, and rollback publishes a new revision', async () => {
    await assertSucceeds(publish(owner(), 'r1', null))
    await assertSucceeds(publish(owner(), 'r2', 'r1'))
    await assertSucceeds(publish(owner(), 'r3', 'r2'))
  })

  it('accepts the settings as the app sends them, homepage included', async () => {
    await assertSucceeds(publish(owner(), 'r1', null, { ...config(), home: structuredClone(DEFAULT_HOME) }))
    await assertFails(publish(owner(), 'r2', 'r1', { ...config(), home: { evil: true } }))
  })

  it.each(['chief', 'unit', 'nobody'])('is refused to %s', async (uid) => {
    await assertFails(publish(as(uid), 'r1', null, config(), uid))
  })

  it('refuses to overwrite a revision the publisher has not seen', async () => {
    await assertSucceeds(publish(owner(), 'r1', null))
    await assertFails(publish(owner(), 'r2', null))
    await assertFails(publish(owner(), 'r2', 'other'))
  })

  it('keeps history unchangeable and the live settings tied to a new version', async () => {
    await assertSucceeds(publish(owner(), 'r1', null))
    await assertFails(updateDoc(doc(owner(), 'platformConfigVersions/r1'), { previousRevision: 'x' }))
    await assertFails(deleteDoc(doc(owner(), 'platformConfigVersions/r1')))
    const changed = config()
    changed.appearance.primary = '#000000'
    await assertFails(setDoc(doc(owner(), 'platformConfig/runtime'), { configuration: changed, revisionId: 'r1', publishedAt: serverTimestamp() }))
    await assertFails(setDoc(doc(owner(), 'platformConfig/runtime'), { configuration: changed, revisionId: 'r9', publishedAt: serverTimestamp() }))
  })

  it.each([
    ['an unknown widget', (c: any) => c.dashboard.order.splice(0, 1, 'custom')],
    ['an unknown module', (c: any) => c.navigation.order.splice(0, 1, 'evil')],
    ['hiding group management', (c: any) => (c.navigation.hiddenFor.group = ['groupLeader'])],
    ['a CSS injection', (c: any) => (c.appearance.primary = 'red;}*{display:none')],
    ['a remote image', (c: any) => (c.brand.crest.ref = 'https://example.com/x.png')],
    ['an extra key', (c: any) => (c.script = 'x')],
    ['a permissions key', (c: any) => (c.brand.roles = ['all'])],
  ])('refuses %s', async (_name, mutate) => {
    const c = config()
    mutate(c)
    await assertFails(publish(owner(), 'r1', null, c))
  })
})

describe('reading settings', () => {
  beforeEach(async () => {
    await assertSucceeds(publish(owner(), 'r1', null))
  })

  it('shows only the public brand before sign-in', async () => {
    await assertSucceeds(getDoc(doc(anonymous(), 'platformConfig/public')))
    await assertFails(getDoc(doc(anonymous(), 'platformConfig/runtime')))
    await assertFails(getDoc(doc(as('pending'), 'platformConfig/runtime')))
  })

  it('gives approved leaders the live settings but not drafts or history', async () => {
    await assertSucceeds(getDoc(doc(as('unit'), 'platformConfig/runtime')))
    await assertFails(getDocs(collection(as('unit'), 'platformConfigVersions')))
    await assertFails(getDoc(doc(as('unit'), 'platformConfigDrafts/current')))
    // The Chef de Groupe's backup holds them.
    await assertSucceeds(getDocs(collection(as('chief'), 'platformConfigVersions')))
  })
})

describe('drafts', () => {
  const draft = (c: any) => ({ configuration: c, baseRevision: null, updatedBy: 'owner', updatedAt: serverTimestamp() })

  it('are owner-only and validated', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'platformConfigDrafts/current'), draft(config())))
    await assertFails(setDoc(doc(as('chief'), 'platformConfigDrafts/current'), draft(config())))
    await assertFails(setDoc(doc(owner(), 'platformConfigDrafts/current'), draft({ schemaVersion: 1 })))
  })
})

describe('brand images', () => {
  const image = (over: object = {}) => ({
    name: 'logo', mime: 'image/webp', data: 'data:image/webp;base64,UklGRg==', sizeBytes: 10, width: 10, height: 10, active: true, ...over,
  })

  it('accepts a small raster image from the owner only', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'platformAssets/a1'), image()))
    await assertFails(setDoc(doc(as('chief'), 'platformAssets/a2'), image()))
  })

  it.each([
    ['SVG', { mime: 'image/svg+xml', data: 'data:image/svg+xml;base64,PHN2Zz4=' }],
    ['a remote URL', { data: 'https://example.com/x.png' }],
    ['an oversized file', { sizeBytes: 200000 }],
    ['an oversized payload', { data: 'data:image/webp;base64,' + 'A'.repeat(210000) }],
  ])('refuses %s', async (_name, over) => {
    await assertFails(setDoc(doc(owner(), 'platformAssets/a1'), image(over)))
  })

  it('can be retired, not rewritten or deleted', async () => {
    await assertSucceeds(setDoc(doc(owner(), 'platformAssets/a1'), image()))
    await assertFails(updateDoc(doc(owner(), 'platformAssets/a1'), { name: 'other' }))
    await assertFails(deleteDoc(doc(owner(), 'platformAssets/a1')))
    await assertSucceeds(updateDoc(doc(owner(), 'platformAssets/a1'), { active: false }))
    await assertFails(getDoc(doc(anonymous(), 'platformAssets/a1')))
  })
})

describe('catalogues', () => {
  const entry = { label: { fr: 'Cuisine', en: 'Kitchen' }, applicableUnitTypes: [], order: 0, active: true }
  const path = 'groups/mls/catalogs/inventoryCategories/entries/e1'

  it('are written by the owner and read by leaders', async () => {
    await assertSucceeds(setDoc(doc(owner(), path), entry))
    await assertSucceeds(getDoc(doc(as('unit'), path)))
    await assertFails(getDoc(doc(as('pending'), path)))
    await assertFails(setDoc(doc(as('chief'), path), entry))
    await assertFails(deleteDoc(doc(owner(), path)))
    await assertFails(setDoc(doc(owner(), 'groups/mls/catalogs/unknown/entries/e1'), entry))
  })
})

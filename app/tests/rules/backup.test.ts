import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, doc, serverTimestamp, setDoc, Timestamp, type Firestore } from 'firebase/firestore'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { exportBackup } from '../../src/backup/export'
import { exportUnitBackup } from '../../src/backup/unit'
import { COLLECTIONS, parseBackup, restore, SINGLES } from '../../src/backup/format'

let env: RulesTestEnvironment
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-mls', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore()
    await setDoc(doc(db, 'platformAccess/owner'), { role: 'platformOwner', enabled: true })
    await setDoc(doc(db, 'groups/mls/access/chief'), { role: 'groupLeader', unitIds: [], subUnitIds: [], enabled: true })
    // One document in every saved place, with the kinds of value the app stores.
    const data = { name: 'Essai', at: new Timestamp(1_700_000_000, 123_456_000), n: 3, part: 2.5, none: null, map: { a: [1, 'b', false] } }
    // Fields a few read rules look at, even for the owner.
    const extra = { unitIds: [], unitId: 'troupe', ownerUnitIds: [], active: true }
    for (const path of SINGLES) await setDoc(doc(db, path), data)
    for (const pattern of COLLECTIONS) await setDoc(doc(db, `${pattern.replaceAll('*', 'x')}/${pattern.endsWith('/photo') ? 'main' : pattern.endsWith('/calendar') ? 'days' : 'x'}`), { ...data, ...extra })
  })
})
afterAll(() => env?.cleanup())

const signedIn = (uid: string) =>
  env.authenticatedContext(uid, { email: `${uid}@example.test`, email_verified: true, firebase: { sign_in_provider: 'google.com' } }).firestore() as unknown as Firestore

const NOTES = 'groups/mls/memberDetails'

describe('backup and restore', () => {
  it('gives the Chef de Groupe everything but private notes, and restores exactly that', async () => {
    const before = await exportBackup(signedIn('chief'))
    // And the Chef de Groupe's own account record.
    expect(Object.keys(before.documents)).toHaveLength(SINGLES.length + COLLECTIONS.length - 1 + 1)
    expect(Object.keys(before.documents).some((p) => p.startsWith(NOTES))).toBe(false)
    const parsed = parseBackup(JSON.stringify(before))

    await env.clearFirestore()
    const host = `http://${process.env.FIRESTORE_EMULATOR_HOST}`
    const target = { host, project: 'demo-mls', token: 'owner' }
    expect(await restore(parsed.documents, target)).toBe(Object.keys(parsed.documents).length)
    // A second restore over a filled database has to be asked for.
    await expect(restore(parsed.documents, target)).rejects.toThrow('not empty')
    expect((await exportBackup(signedIn('chief'))).documents).toEqual(before.documents)
  })

  it('gives a chief of a unit that unit only, private notes included', async () => {
    await env.clearFirestore()
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore()
      const put = (path: string, data: object) => setDoc(doc(db, `groups/mls/${path}`), data)
      await put('access/assistant', { role: 'assistantUnitLeader', unitIds: ['troupe'], subUnitIds: [], enabled: true })
      for (const unitId of ['troupe', 'clan']) {
        await put(`units/${unitId}`, { name: unitId })
        await put(`members/${unitId}-m`, { unitId, subUnitId: null })
        await put(`memberDetails/${unitId}-m`, { notes: 'x' })
        await put(`sessions/${unitId}-s`, { unitId })
        await put(`inventory/${unitId}-i`, { unitIds: [unitId] })
        await put(`inventory/${unitId}-i/moves/x`, { ownerUnitIds: [unitId], unitId: null })
        await put(`activities/${unitId}-a`, { unitId })
        await put(`activities/${unitId}-a/budget/x`, { kind: 'expense' })
        await put(`loans/${unitId}-l`, { borrowerUnitId: unitId, lenderUnitIds: [] })
      }
    })
    const paths = Object.keys((await exportUnitBackup(signedIn('assistant'), ['troupe'])).documents)
    expect(paths).toContain('groups/mls/memberDetails/troupe-m')
    expect(paths).toContain('groups/mls/activities/troupe-a/budget/x')
    expect(paths.filter((p) => p.includes('clan'))).toEqual([])
    await assertFails(exportUnitBackup(signedIn('assistant'), ['clan']))
  })

  it('is not open to the platform owner, and only those who download log it', async () => {
    await assertFails(exportBackup(signedIn('owner')))
    const entry = (uid: string) => ({ actorUid: uid, action: 'backup.export', entityType: 'backup', entityId: uid, timestamp: serverTimestamp() })
    await assertSucceeds(setDoc(doc(collection(signedIn('assistant'), 'groups/mls/audit')), entry('assistant')))
    await assertFails(setDoc(doc(collection(signedIn('owner'), 'groups/mls/audit')), entry('owner')))
    await assertFails(setDoc(doc(collection(signedIn('assistant'), 'groups/mls/audit')), { ...entry('assistant'), entityType: 'access' }))
  })
})

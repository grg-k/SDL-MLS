import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore'
import { assignmentSchema, GROUP_ID, isManager, type Session, type Access, type Assignment, type Identity } from '../auth/model'
import { db } from '../firebase/app'
import type { Branch, Sex } from '../members/branches'

const group = `groups/${GROUP_ID}`

export interface Profile {
  uid: string
  displayName: string
  email: string
}
export type Invitation = Assignment & { email: string }
export interface Unit {
  id: string
  name: string
  type: Branch
  sex: Sex
}
export type SubUnit = Unit & { unitId: string }

/** Creates the person's own profile on first verified sign-in. */
export async function ensureProfile(identity: Identity, displayName: string, language: 'fr' | 'en') {
  const ref = doc(db, 'users', identity.uid)
  if ((await getDoc(ref)).exists()) return
  await setDoc(ref, {
    displayName: (displayName.trim() || identity.email.split('@')[0]!).slice(0, 80),
    email: identity.email,
    language,
    createdAt: serverTimestamp(),
  })
}

function accessBatch(actorUid: string, targetUid: string, access: Access, action: string) {
  const batch = writeBatch(db)
  const audit = doc(collection(db, `${group}/audit`))
  batch.set(audit, { actorUid, action, entityType: 'access', entityId: targetUid, timestamp: serverTimestamp() })
  batch.set(doc(db, `${group}/access/${targetUid}`), {
    role: access.role,
    unitIds: access.unitIds,
    subUnitIds: access.subUnitIds,
    enabled: access.enabled,
    auditId: audit.id,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  })
  return batch
}

/** Turns an invitation for this address into access, if there is one. */
export async function claimInvitation(identity: Identity): Promise<void> {
  const ref = doc(db, `${group}/invitations/${identity.email}`)
  const snapshot = await getDoc(ref)
  if (!snapshot.exists()) return
  const invite = assignmentSchema.parse(snapshot.data())
  const batch = accessBatch(identity.uid, identity.uid, { ...invite, enabled: true }, 'access.claim')
  batch.delete(ref)
  await batch.commit()
}

export async function saveAccess(actorUid: string, targetUid: string, access: Access, isNew: boolean) {
  assignmentSchema.parse(access)
  await accessBatch(actorUid, targetUid, access, isNew ? 'access.grant' : 'access.update').commit()
}

export async function createInvitation(actorUid: string, email: string, assignment: Assignment) {
  const { role, unitIds, subUnitIds } = assignmentSchema.parse(assignment)
  await setDoc(doc(db, `${group}/invitations/${email.trim().toLowerCase()}`), {
    role,
    unitIds,
    subUnitIds,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
  })
}

export const cancelInvitation = (email: string) => deleteDoc(doc(db, `${group}/invitations/${email}`))

type Active = Extract<Session, { status: 'active' }>

/** The accounts this person may manage: all of them, or a Chef d'unité's own CPs. */
export async function loadDirectory(session: Active) {
  const all = (p: string) => getDocs(collection(db, p))
  const some = (list: Awaited<ReturnType<typeof all>>['docs']) => ({ docs: list })
  let users, access, invitations, units, subUnits, owners
  if (session.isOwner || isManager(session)) {
    ;[users, access, invitations, units, subUnits, owners] = await Promise.all(
      ['users', `${group}/access`, `${group}/invitations`, `${group}/units`, `${group}/subUnits`, 'platformAccess'].map(all),
    )
  } else {
    // Each query names one unit exactly, which is how the rules can check it.
    const mine = session.access!.unitIds
    const cps = async (p: string) =>
      some(
        (
          await Promise.all(
            mine.map((id) => getDocs(query(collection(db, p), where('role', '==', 'subUnitLeader'), where('unitIds', '==', [id])))),
          )
        ).flatMap((s) => s.docs),
      )
    ;[access, invitations] = await Promise.all([cps(`${group}/access`), cps(`${group}/invitations`)])
    const found = await Promise.all(access.docs.map((d) => getDoc(doc(db, 'users', d.id))))
    users = some(found.filter((d) => d.exists()) as typeof access.docs)
    units = some((await Promise.all(mine.map((id) => getDoc(doc(db, `${group}/units`, id))))).filter((d) => d.exists()) as typeof access.docs)
    subUnits = some((await Promise.all(mine.map((id) => getDocs(query(collection(db, `${group}/subUnits`), where('unitId', '==', id)))))).flatMap((s) => s.docs))
    owners = some([])
  }
  const rows = <T>(snapshot: ReturnType<typeof some>, key: 'id' | 'uid' | 'email') =>
    snapshot.docs.map((d) => ({ ...d.data(), [key]: d.id }) as T)
  return {
    profiles: rows<Profile>(users!, 'uid').sort((a, b) => a.displayName.localeCompare(b.displayName)),
    ownerIds: new Set(owners!.docs.map((d) => d.id)),
    access: new Map(access!.docs.map((d) => [d.id, d.data() as Access])),
    invitations: rows<Invitation>(invitations!, 'email'),
    units: rows<Unit>(units!, 'id'),
    subUnits: rows<SubUnit>(subUnits!, 'id'),
  }
}
export type Directory = Awaited<ReturnType<typeof loadDirectory>>

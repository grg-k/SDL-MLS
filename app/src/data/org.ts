import { collection, doc, getDoc, getDocs, query, setDoc, where, type DocumentData } from 'firebase/firestore'
import { GROUP_ID, isManager, leadsUnits, type Session } from '../auth/model'
import { db } from '../firebase/app'
import type { Org, SubUnit, Unit } from '../members/model'

const group = `groups/${GROUP_ID}`
const byOrder = <T extends { order: number; name: string }>(list: T[]) => list.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
const withId = <T>(d: { id: string; data: () => DocumentData | undefined }) => ({ ...d.data(), id: d.id }) as T

/** The units and sub-units this person is allowed to see, fetched the way the rules require. */
export async function loadOrg(session: Extract<Session, { status: 'active' }>): Promise<Org> {
  const units = collection(db, `${group}/units`)
  const subUnits = collection(db, `${group}/subUnits`)
  if (isManager(session)) {
    const [u, s] = await Promise.all([getDocs(units), getDocs(subUnits)])
    return { units: byOrder(u.docs.map((d) => withId<Unit>(d))), subUnits: byOrder(s.docs.map((d) => withId<SubUnit>(d))) }
  }
  const access = session.access!
  const ownUnits = (await Promise.all(access.unitIds.map((id) => getDoc(doc(units, id))))).filter((d) => d.exists())
  const ownSubUnits =
    leadsUnits(session)
      ? (await Promise.all(access.unitIds.map((id) => getDocs(query(subUnits, where('unitId', '==', id)))))).flatMap((s) => s.docs)
      : (await Promise.all(access.subUnitIds.map((id) => getDoc(doc(subUnits, id))))).filter((d) => d.exists())
  return {
    units: byOrder(ownUnits.map((d) => withId<Unit>(d))),
    subUnits: byOrder(ownSubUnits.map((d) => withId<SubUnit>(d))),
  }
}

export async function saveUnit({ id, ...unit }: Omit<Unit, 'id'> & { id?: string }) {
  const units = collection(db, `${group}/units`)
  await setDoc(id ? doc(units, id) : doc(units), { name: unit.name.trim(), type: unit.type, sex: unit.sex, order: unit.order, active: unit.active })
}

export async function saveSubUnit({ id, ...s }: Omit<SubUnit, 'id'> & { id?: string }) {
  const subUnits = collection(db, `${group}/subUnits`)
  await setDoc(id ? doc(subUnits, id) : doc(subUnits), {
    unitId: s.unitId,
    name: s.name.trim(),
    type: s.type,
    order: s.order,
    active: s.active,
  })
}

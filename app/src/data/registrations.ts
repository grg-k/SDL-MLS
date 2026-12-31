// Who takes part in an activity, their consent and what they paid. The database is a
// parameter so the rules tests run exactly this code.
import { collection, doc, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore'
import { GROUP_ID } from '../auth/model'

export const CURRENCIES = ['USD', 'LBP'] as const
export type Currency = (typeof CURRENCIES)[number]
export const CONSENTS = ['pending', 'received', 'declined'] as const
export type Consent = (typeof CONSENTS)[number]

export interface Registration {
  memberId: string
  name: string
  unitId: string
  status: 'registered' | 'waitlisted' | 'cancelled'
}

/** Money is kept in whole minor units (US cents, Lebanese pounds); currencies are never added together. */
export interface Fees {
  consent: Consent
  dueUsdCents: number
  dueLbp: number
  paidUsdCents: number
  paidLbp: number
}

export const NO_FEES: Fees = { consent: 'pending', dueUsdCents: 0, dueLbp: 0, paidUsdCents: 0, paidLbp: 0 }

export const toMinor = (amount: number, currency: Currency) => Math.round(amount * (currency === 'USD' ? 100 : 1))
export const fromMinor = (minor: number, currency: Currency) => minor / (currency === 'USD' ? 100 : 1)
export const due = (fees: Fees, currency: Currency) => (currency === 'USD' ? fees.dueUsdCents : fees.dueLbp)
export const paid = (fees: Fees, currency: Currency) => (currency === 'USD' ? fees.paidUsdCents : fees.paidLbp)

export const registrationsPath = (activityId: string) => `groups/${GROUP_ID}/activities/${activityId}/registrations`
export const feesPath = (activityId: string) => `groups/${GROUP_ID}/activities/${activityId}/private`
const activityRef = (db: Firestore, id: string) => doc(db, `groups/${GROUP_ID}/activities/${id}`)

/**
 * Signs a member up, or out. When the activity is full they go on the waiting list.
 * The place counter changes in the same transaction.
 */
export async function setRegistration(db: Firestore, uid: string, activityId: string, member: Pick<Registration, 'memberId' | 'name' | 'unitId'>, take: boolean) {
  const ref = doc(db, registrationsPath(activityId), member.memberId)
  for (let attempt = 1; ; attempt++) {
    try {
      return await runTransaction(db, async (t) => {
        const activity = (await t.get(activityRef(db, activityId))).data()!
        const before = (await t.get(ref)).data()
        const taken = before?.status === 'registered'
        const full = activity.capacity !== null && activity.count >= activity.capacity
        const status: Registration['status'] = !take ? 'cancelled' : taken || !full ? 'registered' : 'waitlisted'
        if (before?.status === status || (!take && !before)) return status
        const delta = (status === 'registered' ? 1 : 0) - (taken ? 1 : 0)
        t.set(ref, {
          memberId: member.memberId,
          name: before?.name ?? member.name,
          unitId: before?.unitId ?? member.unitId,
          status,
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        })
        if (delta) t.update(activityRef(db, activityId), { count: activity.count + delta, lastMember: member.memberId, updatedAt: serverTimestamp() })
        return status
      })
    } catch (error) {
      // Someone else took a place at the same moment: read again.
      if (attempt >= 4 || (error as { code?: string }).code !== 'permission-denied') throw error
    }
  }
}

const stored = (x: Record<string, unknown> | undefined, unitId: string) => ({
  ...NO_FEES,
  lastPaymentId: null,
  ...x,
  unitId: (x?.unitId as string) ?? unitId,
})

export async function saveFees(db: Firestore, uid: string, activityId: string, memberId: string, unitId: string, change: Partial<Pick<Fees, 'consent' | 'dueUsdCents' | 'dueLbp'>>) {
  const ref = doc(db, feesPath(activityId), memberId)
  await runTransaction(db, async (t) => {
    const current = stored((await t.get(ref)).data(), unitId)
    t.set(ref, { ...current, ...change, updatedBy: uid, updatedAt: serverTimestamp() })
  })
}

export class LedgerError extends Error {}

export const newPaymentId = (db: Firestore) => doc(collection(db, 'operations')).id

/** Records money received or given back. The same id twice records it once. */
export async function recordPayment(
  db: Firestore,
  uid: string,
  activityId: string,
  memberId: string,
  unitId: string,
  entry: { currency: Currency; amountMinor: number; kind: 'payment' | 'refund'; note?: string },
  id = newPaymentId(db),
) {
  const ref = doc(db, feesPath(activityId), memberId)
  const payment = doc(db, `${feesPath(activityId)}/${memberId}/payments`, id)
  const { currency, amountMinor, kind, note = '' } = entry
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) throw new LedgerError()
  await runTransaction(db, async (t) => {
    const found = (await t.get(ref)).data()
    if (found?.lastPaymentId === id) return
    const current = stored(found, unitId)
    const key = currency === 'USD' ? 'paidUsdCents' : 'paidLbp'
    const total = current[key] + (kind === 'refund' ? -amountMinor : amountMinor)
    // Nothing can be given back that was not received.
    if (total < 0) throw new LedgerError()
    t.set(ref, { ...current, [key]: total, lastPaymentId: id, updatedBy: uid, updatedAt: serverTimestamp() })
    t.set(payment, { currency, amountMinor, kind, note: note.trim(), actorUid: uid, recordedAt: serverTimestamp() })
  })
}

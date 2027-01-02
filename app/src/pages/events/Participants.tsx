import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isOpen } from '../../activities/model'
import { newRecords, today, type Sheet } from '../../attendance/model'
import { isManager } from '../../auth/model'
import { leadsActivity, seesMoney } from './shared'
import { useConfig } from '../../config/config'
import type { Activity } from '../../data/activities'
import { createSheet, loadSheets } from '../../data/attendance'
import { loadMembers } from '../../data/members'
import {
  CONSENTS, CURRENCIES, due, feesPath, fromMinor, NO_FEES, paid, recordPayment, registrationsPath, saveFees, setRegistration, toMinor,
  type Consent, type Currency, type Fees, type Registration,
} from '../../data/registrations'
import { db } from '../../firebase/app'
import type { MessageKey } from '../../i18n/fr'
import { dateLocale, useI18n } from '../../i18n/i18n'
import { fold, type Member } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill } from '../inventory/format'
import { useAction, useOperation, Refusal } from '../inventory/LoanPanel'
import { downloadCsv } from '../members/download'
import { card } from '../Page'
import type { Active } from './shared'
import { ask } from '../../layout/Confirm'

const STATUS_KEYS: Record<Registration['status'], MessageKey> = {
  registered: 'actRegistered',
  waitlisted: 'actWaitlisted',
  cancelled: 'actNotRegistered',
}
const CONSENT_KEYS: Record<Consent, MessageKey> = { pending: 'actConsentPending', received: 'actConsentReceived', declined: 'actConsentDeclined' }

/** Follows the records of one activity that this person may read: all, or their units'. */
export function useRegistrationRecords<T>(session: Active, path: string, enabled: boolean) {
  const [records, setRecords] = useState<Record<string, T>>({})
  useEffect(() => {
    if (!enabled) return
    const all = collection(db, path)
    const queries = isManager(session) ? [query(all)] : session.access!.unitIds.map((id) => query(all, where('unitId', '==', id)))
    const parts: Record<string, T>[] = []
    const stops = queries.map((q, i) =>
      onSnapshot(
        q,
        (s) => {
          parts[i] = Object.fromEntries(s.docs.map((d) => [d.id, d.data() as T]))
          setRecords(Object.assign({}, ...parts))
        },
        () => {},
      ),
    )
    return () => stops.forEach((stop) => stop())
  }, [session, path, enabled])
  return records
}

function useMoney() {
  const { language } = useI18n()
  return (minor: number, currency: Currency) =>
    `${fromMinor(minor, currency).toLocaleString(dateLocale(language), { maximumFractionDigits: 2 })} ${currency}`
}

/** Consent and both fee ledgers of one member. */
function FeePanel({ uid, activityId, memberId, unitId, fees, readOnly }: { uid: string; activityId: string; memberId: string; unitId: string; fees: Fees; readOnly: boolean }) {
  const { t } = useI18n()
  const money = useMoney()
  const { busy, error, run } = useAction()
  const once = useOperation()
  const [currency, setCurrency] = useState<Currency>('USD')
  const [amount, setAmount] = useState('')
  const step = (c: Currency) => (c === 'USD' ? '0.01' : '1')
  const save = (change: Partial<Fees>) => run(() => saveFees(db, uid, activityId, memberId, unitId, change))

  const record = (kind: 'payment' | 'refund') => {
    const amountMinor = toMinor(Number(amount), currency)
    void run(() => once([currency, amountMinor, kind], (op) => recordPayment(db, uid, activityId, memberId, unitId, { currency, amountMinor, kind }, op))).then(
      (ok) => ok && setAmount(''),
    )
  }

  return (
    // A disabled fieldset shows the figures without letting them be changed.
    <fieldset disabled={readOnly} className="mt-2 min-w-0 rounded-xl bg-canvas p-3">
      <Refusal error={error} />
      <label>
        {t('actConsent')}
        <select className={field} disabled={busy} value={fees.consent} onChange={(e) => void save({ consent: e.target.value as Consent })}>
          {CONSENTS.map((c) => (
            <option key={c} value={c}>
              {t(CONSENT_KEYS[c])}
            </option>
          ))}
        </select>
      </label>
      {/* The key refreshes the boxes when someone else changes a figure. */}
      <form
        key={`${fees.dueUsdCents}-${fees.dueLbp}`}
        className="mt-2 grid gap-2 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          void save({ dueUsdCents: toMinor(Number(data.get('USD')), 'USD'), dueLbp: toMinor(Number(data.get('LBP')), 'LBP') })
        }}
      >
        {CURRENCIES.map((c) => (
          <label key={c}>
            {fill(t('actDue'), { currency: c })}
            <input name={c} type="number" min={0} step={step(c)} className={field} defaultValue={fromMinor(due(fees, c), c)} />
            <span className="text-muted">{fill(t('actPaid'), { paid: money(paid(fees, c), c), left: money(due(fees, c) - paid(fees, c), c) })}</span>
          </label>
        ))}
        <button type="submit" className={`${buttonSecondary} sm:col-span-2`} disabled={busy}>
          {t('actSaveDue')}
        </button>
      </form>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          record('payment')
        }}
      >
        <label className="w-36">
          {t('actAmount')}
          <input required type="number" min={step(currency)} step={step(currency)} className={field} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="w-28">
          {t('actCurrency')}
          <select className={field} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonPrimary} disabled={busy}>
          {t('actPayment')}
        </button>
        <button
          type="button"
          className={buttonSecondary}
          disabled={busy || !(Number(amount) > 0) || toMinor(Number(amount), currency) > paid(fees, currency)}
          onClick={() => record('refund')}
        >
          {t('actRefund')}
        </button>
      </form>
    </fieldset>
  )
}

/** Attendance for this activity uses the ordinary attendance sheets, marked with its id. */
function AttendanceLink({ session, activity, members }: { session: Active; activity: Activity; members: Member[] }) {
  const { language, t } = useI18n()
  const navigate = useNavigate()
  const [sheets, setSheets] = useState<Sheet[] | null>(null)
  const { busy, error, run } = useAction()
  const unitId = activity.unitId!

  useEffect(() => {
    loadSheets(session, activity.fromDate).then((all) => setSheets(all.filter((s) => s.activityId === activity.id)), () => setSheets([]))
  }, [session, activity.id, activity.fromDate])

  const take = () =>
    run(async () => {
      const id = await createSheet(session.identity.uid, {
        title: activity.title.slice(0, 80),
        date: today() < activity.fromDate || today() > activity.toDate ? activity.fromDate : today(),
        type: 'event',
        unitId,
        subUnitId: activity.subUnitId,
        records: newRecords(members, unitId, activity.subUnitId),
        activityId: activity.id,
      })
      navigate(`/attendance/${id}`)
    })

  if (!sheets) return null
  return (
    <div className="mt-3 border-t border-line pt-3">
      {sheets.map((s) => (
        <Link key={s.id} to={`/attendance/${s.id}`} className="mr-3 inline-flex min-h-11 items-center font-semibold text-primary underline">
          {t('parSheet')} · {new Date(`${s.date}T12:00:00`).toLocaleDateString(dateLocale(language))}
        </Link>
      ))}
      <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void take()}>
        {t('parTake')}
      </button>
      <Refusal error={error} />
    </div>
  )
}

export function Participants({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const money = useMoney()
  const [members, setMembers] = useState<Member[] | null>(null)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState('')
  const [failed, setFailed] = useState(false)
  const { busy, error, run } = useAction()
  const { features } = useConfig()
  const uid = session.identity.uid
  // A CP takes attendance; registration, consent and fees are for unit leaders and above.
  const leader = seesMoney(session, activity)
  // The Chef de Groupe reads the list; only the unit's chiefs (or the CG for group activities) change it.
  const edits = leadsActivity(session, activity)
  const registrations = useRegistrationRecords<Registration>(session, registrationsPath(activity.id), leader)
  const fees = useRegistrationRecords<Fees>(session, feesPath(activity.id), leader)

  useEffect(() => {
    if (leader) loadMembers(session).then(setMembers, () => setFailed(true))
  }, [session, leader])

  // Members who may take part, plus anyone already on the list who has since moved or left.
  const eligible = (members ?? []).filter((m) => !m.archived && (activity.unitId === null || m.unitId === activity.unitId) && (activity.subUnitId === null || m.subUnitId === activity.subUnitId))
  const people = [
    ...eligible.map((m) => ({ memberId: m.id, name: `${m.firstName} ${m.lastName}`, unitId: m.unitId })),
    ...Object.values(registrations).filter((r) => !eligible.some((m) => m.id === r.memberId)),
  ].sort((a, b) => a.name.localeCompare(b.name))
  const shown = people.filter((p) => fold(p.name).includes(fold(search)))
  const listed = Object.values(registrations).filter((r) => r.status !== 'cancelled')
  const waiting = listed.filter((r) => r.status === 'waitlisted')
  const total = (pick: (f: Fees, c: Currency) => number, c: Currency) => Object.values(fees).reduce((sum, f) => sum + pick(f, c), 0)

  const exportList = async () => {
    if (!(await ask(t('actConfirmExport')))) return
    downloadCsv(`${activity.title}.csv`, [
      [t('invName'), t('actRegistrations'), t('actConsent'), ...CURRENCIES.flatMap((c) => [fill(t('actDue'), { currency: c }), `${t('actAmount')} ${c}`])],
      ...listed.map((r) => {
        const f = fees[r.memberId] ?? NO_FEES
        return [r.name, t(STATUS_KEYS[r.status]), t(CONSENT_KEYS[f.consent]), ...CURRENCIES.flatMap((c) => [String(fromMinor(due(f, c), c)), String(fromMinor(paid(f, c), c))])]
      }),
    ])
  }

  return (
    <>
      <section className={`${card} print:hidden`}>
        <p className="text-lg font-bold">
          {t('actRegistrations')} : {activity.count}
          {activity.capacity !== null && ` / ${activity.capacity}`}
        </p>
        {leader && waiting.length > 0 && <p>{fill(t('parWaiting'), { n: String(waiting.length) })}</p>}
        {leader &&
          CURRENCIES.filter((c) => total(due, c) || total(paid, c)).map((c) => (
            <p key={c}>{fill(t('actTotals'), { currency: c, paid: money(total(paid, c), c), due: money(total(due, c), c) })}</p>
          ))}
        {leader && listed.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={buttonSecondary} onClick={exportList}>
              {t('actExport')}
            </button>
            <button type="button" className={buttonSecondary} onClick={() => window.print()}>
              {t('parPrint')}
            </button>
          </div>
        )}
        {features.attendance && edits && activity.unitId !== null && members && <AttendanceLink session={session} activity={activity} members={members} />}
      </section>
      {/* Paper only: names with empty boxes to tick on site. */}
      <table className="hidden w-full text-left print:table">
        <caption className="text-left text-lg font-bold">{activity.title}</caption>
        <tbody>
          {listed
            .filter((r) => r.status === 'registered')
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((r) => (
              <tr key={r.memberId} className="border-b border-line">
                <td className="py-1">☐</td>
                <td>{r.name}</td>
                <td>{t(CONSENT_KEYS[(fees[r.memberId] ?? NO_FEES).consent])}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <Refusal error={error} />
      {failed && <p role="alert">{t('genericError')}</p>}
      {leader && members && (
        <section className={`${card} print:hidden`}>
          <label>
            {t('actSearch')}
            <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {people.length === 0 && <p className="mt-2">{t('actNoMembers')}</p>}
          <ul className="mt-2">
            {shown.map((p) => {
              const status = registrations[p.memberId]?.status ?? 'cancelled'
              const on = status !== 'cancelled'
              return (
                <li key={p.memberId} className="border-t border-line py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="mr-auto">{p.name}</strong>
                    <span className={status === 'registered' ? 'font-semibold text-positive' : 'text-muted'}>{t(STATUS_KEYS[status])}</span>
                    {edits && (status === 'waitlisted' || !on) && isOpen(activity.state) && (
                      <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void run(() => setRegistration(db, uid, activity.id, p, true))}>
                        {t('actRegister')}
                      </button>
                    )}
                    {edits && on && (
                      <button type="button" className={buttonSecondary} disabled={busy} onClick={() => void run(() => setRegistration(db, uid, activity.id, p, false))}>
                        {t('actUnregister')}
                      </button>
                    )}
                    {registrations[p.memberId] && (
                      <button type="button" className={buttonSecondary} aria-expanded={open === p.memberId} onClick={() => setOpen(open === p.memberId ? '' : p.memberId)}>
                        {t('actFees')}
                      </button>
                    )}
                  </div>
                  {open === p.memberId && registrations[p.memberId] && (
                    <FeePanel uid={uid} activityId={activity.id} memberId={p.memberId} unitId={registrations[p.memberId]!.unitId} fees={fees[p.memberId] ?? NO_FEES} readOnly={!edits} />
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

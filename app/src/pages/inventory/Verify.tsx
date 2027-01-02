import { useEffect, useState } from 'react'
import { BackLink } from '../../layout/BackLink'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { isManager, leadsUnits, type Session } from '../../auth/model'
import { addCheck, manages, watchItems } from '../../data/inventory'
import { correctStock } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import type { Item } from '../../inventory/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { PageTitle } from '../Page'
import { fill, quantityField, useQuantity } from './format'
import { card } from './labels'
import { Refusal, useAction } from '../../layout/action'
import { useOperation } from './LoanPanel'
import { Loading } from '../../layout/States'

type Active = Extract<Session, { status: 'active' }>

function Row({ session, item }: { session: Active; item: Item }) {
  const { t } = useI18n()
  const quantity = useQuantity()
  const [counted, setCounted] = useState('')
  const [done, setDone] = useState(false)
  const { busy, error, run } = useAction()
  const once = useOperation()

  const save = async (value: number) => {
    const ok = await run(async () => {
      if (value !== item.available) {
        await once([item.id, item.available, value], (op) => correctStock(db, session.identity.uid, item.id, item.available, value, '', op))
      }
      await addCheck(session, item, { countedQty: value, condition: item.damaged > 0 ? 'damaged' : 'good', note: '' })
    })
    if (ok) {
      setDone(true)
      setCounted('')
    }
  }

  return (
    <li className="border-t border-line py-3">
      <Link to={`/inventory/${item.id}`} className="inline-flex min-h-11 items-center font-semibold text-primary">
        {item.name}
      </Link>
      <p>{fill(t('invExpectedQty'), { quantity: quantity(item.available, item.measure) })}</p>
      <form
        className="mt-2 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (counted !== '') void save(Number(counted))
        }}
      >
        <button type="button" className={buttonPrimary} disabled={busy} onClick={() => void save(item.available)}>
          {t('invCorrect')}
        </button>
        <input
          {...quantityField(item.measure, 0)}
          required={false}
          aria-label={`${t('invCounted')} : ${item.name}`}
          placeholder={t('invCounted')}
          className={`${field} w-32`}
          value={counted}
          onChange={(e) => setCounted(e.target.value)}
        />
        <button type="submit" className={buttonSecondary} disabled={busy || counted === ''}>
          {t('invFix')}
        </button>
        {done && <strong role="status" className="text-positive">{t('invVerified')}</strong>}
      </form>
      <Refusal error={error} />
    </li>
  )
}

/** Goes through the shelves: confirm each figure, or enter what is really there. */
export function Verify() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [items, setItems] = useState<Item[] | null>(null)
  const [location, setLocation] = useState('')
  const leader = session.status === 'active' && (isManager(session) || leadsUnits(session))

  useEffect(() => {
    if (session.status !== 'active' || !leader) return
    return watchItems(session, setItems, () => setItems([]))
  }, [session, leader])

  if (session.status !== 'active' || !leader) return <PageTitle title={t('pageNotFound')} />
  if (!items) return <Loading />
  const mine = items.filter((i) => i.active && manages(session, i))
  const places = [...new Set(mine.map((i) => i.location).filter(Boolean))].sort()

  return (
    <>
      <BackLink to="/inventory">
        ← {t('invBack')}
      </BackLink>
      <PageTitle title={t('invVerify')} />
      <section className={card}>
        <p className="mb-2 text-muted">{t('invVerifyHelp')}</p>
        <label>
          {t('invByLocation')}
          <select className={field} value={location} onChange={(e) => setLocation(e.target.value)}>
            <option value="">{t('invAll')}</option>
            {places.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <ul className="mt-2">
          {mine
            .filter((i) => !location || i.location === location)
            .map((i) => (
              <Row key={i.id} session={session} item={i} />
            ))}
        </ul>
      </section>
    </>
  )
}

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { isManager, leadsUnits } from '../../auth/model'
import { HISTORY_LIMIT, loadHistory, loadItems, loadUnitNames } from '../../data/inventory'
import { useI18n } from '../../i18n/i18n'
import type { Item, Move, MoveType } from '../../inventory/model'
import { fold, type Unit } from '../../members/model'
import { field } from '../AuthScreen'
import { PageTitle } from '../Page'
import { card, MOVE_KEYS } from './labels'
import { MoveList } from './MoveList'
import { Failure, Loading } from '../../layout/States'

const day = (time: number) => new Date(time).toLocaleDateString('en-CA')

/** Everything that happened to the equipment, newest first. */
export function History() {
  const { session } = useAuth()
  const { t } = useI18n()
  const [data, setData] = useState<{ moves: Move[]; units: Unit[]; items: Item[] } | null>(null)
  const [failed, setFailed] = useState(false)
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [unit, setUnit] = useState('')
  const [person, setPerson] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const leader = session.status === 'active' && (isManager(session) || leadsUnits(session))

  useEffect(() => {
    if (session.status !== 'active' || !leader) return
    Promise.all([loadHistory(session), loadUnitNames(session), loadItems(session)]).then(
      ([moves, units, items]) => setData({ moves, units, items }),
      () => setFailed(true),
    )
  }, [session, leader])

  if (!leader) return <PageTitle title={t('pageNotFound')} />
  if (failed) return <Failure />
  if (!data) return <Loading />

  const { moves, units, items } = data
  const people = [...new Set(moves.map((m) => m.actorName))].sort()
  const types = [...new Set(moves.map((m) => m.type))]
  const shown = moves.filter(
    (m) =>
      (!type || m.type === type) &&
      (!unit || m.unitId === unit || items.find((i) => i.id === m.itemId)?.unitIds.includes(unit)) &&
      (!person || m.actorName === person) &&
      (!from || day(m.date) >= from) &&
      (!to || day(m.date) <= to) &&
      fold(`${m.itemName} ${m.note}`).includes(fold(search)),
  )

  const select = (label: string, value: string, onChange: (v: string) => void, options: { value: string; label: string }[]) => (
    <label>
      {label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t('invAll')}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <>
      <Link to="/inventory" className="back-link">
        ← {t('invBack')}
      </Link>
      <PageTitle title={t('invHistory')} />
      <section className={card}>
        <label>
          {t('invSearch')}
          <input type="search" className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-primary">{t('invFilters')}</summary>
          <div className="grid gap-3 sm:grid-cols-3">
            {select(t('invWhat'), type, setType, types.map((x: MoveType) => ({ value: x, label: t(MOVE_KEYS[x]) })))}
            {select(t('invBorrower'), unit, setUnit, units.map((u) => ({ value: u.id, label: u.name })))}
            {select(t('invPerson'), person, setPerson, people.map((p) => ({ value: p, label: p })))}
            <label>
              {t('invFromDate')}
              <input type="date" className={field} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label>
              {t('invToDate')}
              <input type="date" className={field} value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
          </div>
        </details>
        {moves.length >= HISTORY_LIMIT && <p className="text-muted">{t('invRecentOnly')}</p>}
        {shown.length === 0 ? (
          <p className="mt-4">{t('invNoHistory')}</p>
        ) : (
          <MoveList moves={shown} units={units} showItem measureOf={(m) => items.find((i) => i.id === m.itemId)?.measure ?? 'piece'} />
        )}
      </section>
    </>
  )
}

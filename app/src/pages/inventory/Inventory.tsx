import { groupingFor, sections, SHARED } from '../../members/sections'
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { today } from '../../attendance/model'
import { useAuth } from '../../auth/context'
import { isCp, isManager, leadsUnits } from '../../auth/model'
import { loadEntries, type Entry } from '../../data/catalogs'
import { loadUnitNames, watchItems, watchLoans, watchNeeds } from '../../data/inventory'
import { createItem } from '../../data/inventoryOps'
import { loadOrg } from '../../data/org'
import { db } from '../../firebase/app'
import { useI18n } from '../../i18n/i18n'
import type { Item, Loan, Need } from '../../inventory/model'
import { notices } from '../../inventory/notices'
import type { SubUnit, Unit } from '../../members/model'
import { buttonPrimary } from '../AuthScreen'
import { PageTitle } from '../Page'
import { Borrowing } from './Borrowing'
import { NoticeList, QuickActions, viewerOf } from './Notices'
import { ItemForm } from './ItemForm'
import { Refusal, useAction } from '../../layout/action'
import { useOperation } from './LoanPanel'
import { card } from './labels'
import { StockList } from './StockList'
import { Failure, Loading } from '../../layout/States'

type Tab = 'units' | 'patrol' | 'group' | 'borrow'

export function Inventory({ title }: { title: string }) {
  const { session } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  // In the address, so that going back from an item returns to the same tab.
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<{ units: Unit[]; subUnits: SubUnit[]; categories: Entry[] } | null>(null)
  const [items, setItems] = useState<Item[] | null>(null)
  const [needs, setNeeds] = useState<Need[]>([])
  const [loans, setLoans] = useState<Loan[]>([])
  const [failed, setFailed] = useState(false)
  const [adding, setAdding] = useState(false)
  const { error, busy, run } = useAction()
  const once = useOperation()

  useEffect(() => {
    if (session.status !== 'active') return
    const fail = () => setFailed(true)
    Promise.all([loadUnitNames(session), loadEntries('inventoryCategories'), loadOrg(session)]).then(
      ([units, categories, org]) => setData({ units, categories, subUnits: org.subUnits }),
      fail,
    )
    // These follow the database, so what others change appears by itself.
    const stops = [watchItems(session, setItems, fail), watchNeeds(session, setNeeds, fail), watchLoans(session, setLoans, fail)]
    return () => stops.forEach((stop) => stop())
  }, [session])

  if (session.status !== 'active') return null
  if (failed) return <Failure />
  if (!data || !items) return <Loading />

  const { units, subUnits, categories } = data
  const manager = isManager(session)
  const grouping = groupingFor(session)
  const leader = manager || leadsUnits(session)
  const cp = isCp(session)
  const patrol = cp ? subUnits.filter((s) => s.active && session.access!.subUnitIds.includes(s.id)) : []
  const myUnits = session.access?.unitIds ?? []
  // Opened from "+ Ajouter" on the homepage.
  const logging = params.get('log') === '1' && leader
  const asked = params.get('tab')
  const tab: Tab = asked === 'patrol' ? asked : leader && (asked === 'group' || asked === 'borrow') ? asked : 'units'
  const tabs: { id: Tab; label: string }[] = [
    { id: 'units', label: t(manager ? 'invTabUnits' : 'invTabOurs') },
    { id: 'patrol', label: t('invTabPatrol') },
    ...(leader ? [{ id: 'group' as const, label: t('invTabGroup') }] : []),
  ]
  const todo = notices(viewerOf(session), items, needs, loans, today())
  // Group stock is added by managers only.
  const canAdd = tab === 'units' ? leadsUnits(session) : tab === 'patrol' ? patrol.length > 0 : tab === 'group' && manager

  return (
    <>
      <PageTitle title={tab === 'borrow' ? t('navBorrow') : title} />
      {logging && (
        <section className={card}>
          <QuickActions session={session} items={items} />
        </section>
      )}
      {(leader || cp) && tab !== 'borrow' && (
        <div role="group" aria-label={title} className="tabs mb-4">
          {tabs.map((x) => (
            <button
              key={x.id}
              type="button"
              aria-pressed={tab === x.id}
              className={`tab ${tab === x.id ? 'tab-on' : ''}`}
              onClick={() => {
                setAdding(false)
                setParams(x.id === 'units' ? {} : { tab: x.id }, { replace: true })
              }}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}
      <Refusal error={error} />
      {todo.length > 0 && tab !== 'borrow' && (
        <details className={card}>
          <summary className="min-h-11 cursor-pointer content-center font-bold">
            {t('invToDo')} ({todo.length})
          </summary>
          <NoticeList list={todo} units={units} />
        </details>
      )}
      {tab === 'borrow' ? (
        <Borrowing needs={needs} loans={loans} units={units} items={items} busy={busy} run={run} />
      ) : (
        <>
          {canAdd &&
            (adding ? (
              <ItemForm
                categories={categories}
                units={tab === 'units' ? units.filter((u) => u.active && myUnits.includes(u.id)) : []}
                manager={manager && tab === 'group'}
                patrol={tab === 'patrol' ? patrol : undefined}
                onCancel={() => setAdding(false)}
                onSave={async (details, first) => {
                  navigate(`/inventory/${await once([details, first], (op) => createItem(db, session.identity.uid, details, first, op))}`)
                }}
              />
            ) : (
              <button type="button" className={`${buttonPrimary} mb-4 text-sm`} onClick={() => setAdding(true)}>
                {t('invAdd')}
              </button>
            ))}
          <p className="mb-2 text-sm text-muted">{t(tab === 'group' ? 'invGroupHelp' : tab === 'patrol' ? 'invPatrolHelp' : 'invUnitsHelp')}</p>
          <StockList
            key={tab}
            items={items.filter((i) => (tab === 'group' ? i.unitIds.length === 0 : tab === 'patrol' ? !!i.subUnitId : i.unitIds.length > 0 && !i.subUnitId))}
            units={units}
            categories={categories}
            busy={busy}
            run={run}
            filename={title}
            loans={loans}
            split={
              // Group stock belongs to no branche; a chief's own stock has no patrouille to cut by.
              tab === 'group' || (tab === 'units' && grouping !== 'branch')
                ? undefined
                : (list) =>
                    sections(
                      grouping,
                      list,
                      (i) => ({ unitId: i.unitIds.length > 1 ? SHARED : i.unitIds[0]!, subUnitId: i.subUnitId }),
                      { units, subUnits },
                      { wholeUnit: t('attWholeUnit'), shared: t('secShared') },
                    )
            }
          />
        </>
      )}
    </>
  )
}

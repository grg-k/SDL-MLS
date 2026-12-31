import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Session } from '../../auth/model'
import { isCp, isManager, ledUnits } from '../../auth/model'
import { manages } from '../../data/inventory'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import type { Item } from '../../inventory/model'
import type { Notice, NoticeKind, Viewer } from '../../inventory/notices'
import type { Unit } from '../../members/model'
import { fill } from './format'
import { Refusal, useAction, useDay, useOperation } from './LoanPanel'
import { QuickLog } from './QuickLog'
import { logStock } from '../../data/inventoryOps'
import { db } from '../../firebase/app'
import { buttonSecondary, field } from '../AuthScreen'
import { unitNames } from './labels'

type Active = Extract<Session, { status: 'active' }>

export const NOTICE_KEYS: Record<NoticeKind, MessageKey> = {
  request: 'noteRequest',
  offer: 'noteOffer',
  overdue: 'noteOverdue',
  due: 'noteDue',
  collect: 'noteCollect',
  reserved: 'noteReserved',
  declined: 'noteDeclined',
  damaged: 'noteDamaged',
  low: 'noteLow',
  expiry: 'noteExpiry',
}

export const viewerOf = (session: Active): Viewer => ({
  manager: isManager(session),
  leads: ledUnits(session),
  // A manager looks after everything; others their own, not the group's stock.
  items: (item) =>
    manages(session, item) || (isCp(session) && item.unitIds.some((id) => session.access!.unitIds.includes(id))),
})

export function NoticeList({ list, units, limit }: { list: Notice[]; units: Unit[]; limit?: number }) {
  const { t } = useI18n()
  const day = useDay()
  return (
    <ul>
      {list.slice(0, limit).map((n) => (
        <li key={n.key} className="border-t border-line">
          <Link
            to={['request', 'offer', 'collect', 'reserved', 'declined'].includes(n.kind) || !n.itemId ? '/inventory?tab=borrow' : `/inventory/${n.itemId}`}
            className="block min-h-11 content-center py-2 hover:bg-canvas"
          >
            <span className={n.kind === 'overdue' ? 'font-bold text-negative' : ''}>
              {fill(t(NOTICE_KEYS[n.kind]), { what: n.what, who: n.unitId ? unitNames(units, [n.unitId]) : t('invGroupStock'), date: n.date ? day(n.date) : '' })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

/** The everyday entries, without going through the inventory first. */
export function QuickActions({ session, items }: { session: Active; items: Item[] }) {
  const { t } = useI18n()
  const [chosen, setChosen] = useState('')
  const { busy, error, run } = useAction()
  const once = useOperation()
  const mine = items.filter((i) => i.active && manages(session, i))
  const item = mine.find((i) => i.id === chosen)
  const link = `${buttonSecondary} inline-flex items-center`
  return (
    <div className="not-first:mt-3 not-first:border-t not-first:border-line not-first:pt-3">
      {mine.length > 0 && (
        <label>
          {t('invQuick')}
          <select className={field} value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">{t('invChoose')}</option>
            {mine.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Refusal error={error} />
      {item && (
        <div className="mt-2">
          <QuickLog
            key={item.id}
            item={item}
            busy={busy}
            onLog={(type, q, note, expiry) =>
              run(() => once([item.id, type, q, note, expiry], (op) => logStock(db, session.identity.uid, item.id, type, q, note, expiry, op)))
            }
          />
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link to="/inventory?tab=borrow" className={link}>
          {t('invNeedNew')}
        </Link>
        <Link to="/inventory/verify" className={link}>
          {t('invVerify')}
        </Link>
      </div>
    </div>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { acknowledge, hasAcknowledged, type Announcement } from '../data/announcements'
import { useAvatar } from '../data/avatars'
import { usePicture } from '../data/pictures'
import { useI18n } from '../i18n/i18n'
import { Avatar } from '../layout/Avatar'
import { Icon } from '../layout/Icon'
import { useDay } from './inventory/LoanPanel'

export const ACKNOWLEDGED = 'mls:acknowledged'

const LOOK = {
  normal: { bar: 'border-l-primary', label: 'annNormal' },
  important: { bar: 'border-l-accent', label: 'annImportant' },
  urgent: { bar: 'border-l-negative', label: 'annUrgent' },
} as const

/**
 * Who, what and when; the colour of the edge says how pressing. Clicking goes to the task it is
 * about, else shows the rest. `full` shows everything at once, as on the announcements page.
 */
export function AnnouncementCard({ a, full = false, children }: { a: Announcement; full?: boolean; children?: ReactNode }) {
  const { session } = useAuth()
  const { t } = useI18n()
  const day = useDay()
  const picture = usePicture(a.picture || undefined)
  const [chosen, setChosen] = useState(false)
  const [acked, setAcked] = useState<boolean | null>(null)
  const uid = session.status === 'active' ? session.identity.uid : ''

  useEffect(() => {
    if (a.needsAck && uid) void hasAcknowledged(a.id, uid).then(setAcked, () => {})
  }, [a.id, a.needsAck, uid])

  const look = LOOK[a.priority]
  const avatar = useAvatar(a.authorUid ?? '-')
  const author = a.authorName || t('annUnknown')
  const open = full || chosen
  const link = a.link.startsWith('https://')

  const body = (
    <>
      <Avatar src={avatar} name={author} className="size-9 text-xs" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <strong className="truncate">{a.authorUid === uid ? t('annYou') : author}</strong>
          <span className="shrink-0 text-xs text-muted">{day(a.publishAt)}</span>
        </span>
        <span className="sr-only">{t(look.label)} : </span>
        <span className={`block whitespace-pre-line break-words ${open ? '' : 'line-clamp-2'}`}>{a.message}</span>
      </span>
    </>
  )
  const row = 'flex w-full items-start gap-3 rounded-lg px-3 py-2 text-left'

  return (
    <article className={`rounded-lg border border-l-4 border-line bg-white text-sm ${look.bar}`}>
      {a.target ? (
        <Link to={a.target} className={`${row} hover:bg-canvas`}>
          {body}
        </Link>
      ) : full ? (
        <div className={row}>{body}</div>
      ) : (
        <button type="button" className={`${row} hover:bg-canvas`} aria-expanded={open} onClick={() => setChosen(!chosen)}>
          {body}
        </button>
      )}
      {open && picture && <img src={picture} alt="" loading="lazy" className="mx-3 mb-2 max-h-56 rounded-md object-cover" />}
      {((open && link) || a.needsAck || children) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 pb-1">
          {open && link && (
            <a href={a.link} target="_blank" rel="noopener noreferrer" className="text-link">
              {t('annOpenLink')}
              <Icon name="external" className="size-4" />
            </a>
          )}
          {a.needsAck && acked === false && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                void acknowledge(a.id, uid).then(() => {
                  setAcked(true)
                  // The notification list counts unconfirmed news.
                  window.dispatchEvent(new Event(ACKNOWLEDGED))
                })
              }
            >
              {t('annAck')}
            </button>
          )}
          {a.needsAck && acked && (
            <span className="inline-flex min-h-11 items-center gap-1 text-positive">
              <Icon name="check" className="size-4" />
              {t('annAcked')}
            </span>
          )}
          {children}
        </div>
      )}
    </article>
  )
}

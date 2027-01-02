import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { BackLink } from '../../layout/BackLink'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../../auth/context'
import { isManager, ledUnits } from '../../auth/model'
import { updateMeeting, watchActivity, type Activity } from '../../data/activities'
import { saveMeetingFile, watchPlan, watchPlay, type Game, type Plan, type Play, type Step } from '../../data/meetingFile'
import { useI18n } from '../../i18n/i18n'
import { Failure, Loading } from '../../layout/States'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction, useDay } from '../inventory/LoanPanel'
import { PageTitle } from '../Page'
import { Rows, type Column } from './Rows'
import { AimSelect } from './AimSelect'
import { leadsActivity } from '../events/shared'
import { Prose } from './Prose'
import { entries, GameMaterial } from './GameMaterial'
import { addMaterial, Materials, type NewLine } from '../events/Materials'

const STEP: Column<Step>[] = [{ key: 'time', label: 'fileTime', type: 'time' }, { key: 'what', label: 'fileWhat' }]
const GAME: Column<Game>[] = [
  { key: 'title', label: 'meetTheme' },
  { key: 'type', label: 'fileType' },
  { key: 'lead', label: 'meetLead' },
  { key: 'aim', label: 'meetAim' },
  { key: 'rules', label: 'fileRules', long: true },
  { key: 'material', label: 'fileMaterial', long: true },
]
/** What the games need, one entry per line or comma: "2 cordes", "- ballon". */
const gameMaterial = (games: Game[]) =>
  games.flatMap((g) =>
    entries(g.material).flatMap((text) => {
      const [, count, what = ''] = /^(\d+\s*[x×]?\s+)?(.*)$/.exec(text) ?? []
      return what ? [{ what, quantity: parseInt(count ?? '1', 10), game: g.title }] : []
    }),
  )
const Part = ({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) => (
  <section className={`border-t border-line pt-4 ${className}`}>
    <h2 className="section-title mb-2">{title}</h2>
    {children}
  </section>
)

/** One réunion's file, prepared the week before. */
export function Meeting() {
  const { eventId = '' } = useParams()
  const { session } = useAuth()
  const { t } = useI18n()
  const day = useDay()
  const [activity, setActivity] = useState<Activity | null | undefined>(undefined)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [play, setPlay] = useState<Play | null>(null)
  const [failed, setFailed] = useState(false)
  // Filled when editing starts, so that another chief's save does not overwrite what is being typed.
  const [draft, setDraft] = useState<{ head: Pick<Activity, 'title' | 'aim' | 'note' | 'fromDate'>; plan: Plan; play: Play; adds: NewLine[] } | null>(null)
  const { busy, error, run } = useAction()

  // A CP reads the plan only.
  const leader = session.status === 'active' && (isManager(session) || (!!activity?.unitId && ledUnits(session).includes(activity.unitId)))
  useEffect(() => watchActivity(eventId, setActivity, () => setActivity(null)), [eventId])
  useEffect(() => watchPlan(eventId, setPlan, () => setFailed(true)), [eventId])
  useEffect(() => {
    if (leader) return watchPlay(eventId, setPlay, () => setFailed(true))
  }, [eventId, leader])

  if (session.status !== 'active') return null
  if (activity === null) return <PageTitle title={t('pageNotFound')} />
  if (failed) return <Failure />
  if (!activity || !plan || (leader && !play)) return <Loading />

  const editable = !!activity.unitId && ledUnits(session).includes(activity.unitId)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const { head, plan, play, adds } = draft!
    const ok = await run(async () => {
      await updateMeeting(activity.id, { ...head, title: head.title.trim(), toDate: head.fromDate })
      await saveMeetingFile(session.identity.uid, activity.id, plan, play)
      // What was picked inside a game joins the list once, unless it was taken out again or is there already.
      const asked = gameMaterial(play.games).map((w) => w.what)
      const listed = activity.lines.map((l) => l.what)
      for (const added of adds) {
        const { what } = added.line
        if (!asked.includes(what) || listed.includes(what) || listed.length >= 40) continue
        await addMaterial(session.identity.uid, activity.id, added)
        listed.push(what)
      }
    })
    if (ok) setDraft(null)
  }

  const back = (
    <BackLink to={`/meetings?unit=${activity.unitId ?? ''}`}>
      ← {t('invBack')}
    </BackLink>
  )

  if (draft) {
    const head = (key: keyof typeof draft.head, value: string) => setDraft({ ...draft, head: { ...draft.head, [key]: value } })
    const change = (part: Partial<Plan>) => setDraft({ ...draft, plan: { ...draft.plan, ...part } })
    const changePlay = (part: Partial<Play>) => setDraft({ ...draft, play: { ...draft.play, ...part } })
    // Picked material is written in the game at once, and waits for Save to join the list.
    const pick = (game: number, added: NewLine) =>
      setDraft((d) => {
        if (!d) return d
        const { what, quantity } = added.line
        if (entries(d.play.games[game]?.material ?? '').some((e) => e === what || e === `${quantity} ${what}`)) return d
        const games = d.play.games.map((g, i) => (i === game ? { ...g, material: [...entries(g.material), quantity > 1 ? `${quantity} ${what}` : what].join('\n') } : g))
        return { ...d, play: { ...d.play, games }, adds: [...d.adds, added] }
      })
    const gameColumns = GAME.map((c) =>
      c.key === 'material'
        ? { ...c, render: (value: string, set: (value: string) => void, game: number) => <GameMaterial session={session} money={leadsActivity(session, activity)} value={value} onChange={set} onAdd={(added) => pick(game, added)} /> }
        : c,
    )
    return (
      <form className="space-y-4 rounded-xl border border-line bg-white p-3 text-sm sm:p-8" onSubmit={(e) => void save(e)}>
        <PageTitle title={activity.title} />
        <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
          <label>
            {t('attDate')}
            <input required type="date" className={field} value={draft.head.fromDate} onChange={(e) => head('fromDate', e.target.value)} />
          </label>
          <label className="min-w-0 flex-1 basis-48 max-sm:col-span-2">
            {t('meetTheme')}
            <input required maxLength={80} className={field} value={draft.head.title} onChange={(e) => head('title', e.target.value)} />
          </label>
          <AimSelect value={draft.head.aim ?? ''} onChange={(v) => head('aim', v)} />
          <label className="min-w-0 basis-40 max-sm:col-span-2">
            {t('meetNote')}
            <input maxLength={200} className={field} value={draft.head.note} onChange={(e) => head('note', e.target.value)} />
          </label>
        </div>
        <Part title={t('fileReminders')}>
          <textarea aria-label={t('fileReminders')} rows={3} maxLength={1000} className={field} value={draft.plan.reminders} onChange={(e) => change({ reminders: e.target.value })} />
        </Part>
        <Part title={t('wsProgramme')}>
          <Rows rows={draft.plan.programme} columns={STEP} keep="time" max={30} add="fileAddStep" onChange={(programme) => change({ programme })} />
        </Part>
        <Part title={t('fileStory')}>
          <textarea aria-label={t('fileStory')} rows={4} maxLength={4000} className={field} value={draft.play.story} onChange={(e) => changePlay({ story: e.target.value })} />
        </Part>
        <Part title={t('fileGames')}>
          <Rows rows={draft.play.games} columns={gameColumns} max={15} add="fileAddGame" onChange={(games) => changePlay({ games })} />
        </Part>
        <Refusal error={error} />
        {/* Stays in reach while a long file is being written. */}
        <div className="sticky bottom-0 flex gap-2 border-t border-line bg-white py-3">
          <button type="submit" className={buttonPrimary} disabled={busy || !draft.head.title.trim()}>
            {t('save')}
          </button>
          <button type="button" className={buttonSecondary} onClick={() => setDraft(null)}>
            {t('cancel')}
          </button>
        </div>
      </form>
    )
  }

  const words = (value: string) => <Prose text={value} />
  const written = plan.reminders || plan.programme.length > 0 || (play && (play.story || play.games.length > 0))
  return (
    <div className="space-y-5 rounded-xl border border-line bg-white p-3 text-sm sm:p-8">
      <header>
        {back}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold break-words lg:text-3xl">{activity.title}</h1>
            <p className="text-muted">{[day(activity.fromDate), activity.aim, activity.note].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {editable && (
              <button
                type="button"
                className={buttonPrimary}
                onClick={() => setDraft({ head: { title: activity.title, aim: activity.aim ?? '', note: activity.note ?? '', fromDate: activity.fromDate }, plan, play: play!, adds: [] })}
              >
                {t('edit')}
              </button>
            )}
            {!isManager(session) && (
              <Link to={`/attendance?new=1&unit=${activity.unitId}&date=${activity.fromDate}`} className={buttonSecondary}>
                {t('meetRollCall')}
              </Link>
            )}
          </div>
        </div>
      </header>

      {!written && <p className="border-t border-line pt-4 text-muted">{t('fileNothing')}</p>}
      {/* Only what is written is shown: the timing beside what to remember, on a wide screen. */}
      {written && (
        <div className="grid items-start gap-5 lg:grid-cols-2 lg:gap-x-10">
          {plan.programme.length > 0 && (
            <Part title={t('wsProgramme')}>
              {plan.programme.map((s, i) => (
                <p key={i} className="flex gap-3 border-b border-line py-2">
                  <span className="w-14 shrink-0 font-bold text-primary tabular-nums">{s.time}</span>
                  <span className="min-w-0 break-words">{s.what}</span>
                </p>
              ))}
            </Part>
          )}
          <div className="space-y-5">
            {plan.reminders && <Part title={t('fileReminders')}>{words(plan.reminders)}</Part>}
            {play?.story && <Part title={t('fileStory')}>{words(play.story)}</Part>}
          </div>
        </div>
      )}
      {play && play.games.length > 0 && (
        <Part title={t('fileGames')}>
          {/* One under the other, at reading width: rules run to paragraphs and lists. */}
          <ol className="divide-y divide-line">
            {play.games.map((g, i) => (
              <li key={i} className="grid gap-3 py-4 first:pt-1 last:pb-0 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
                <header>
                  <h3 className="text-lg font-bold break-words">
                    <span className="mr-2 text-primary tabular-nums">{i + 1}.</span>
                    {g.title}
                  </h3>
                  <p className="mt-1 flex flex-wrap gap-1 empty:hidden">
                    {[g.type, g.lead].filter(Boolean).map((v, n) => (
                      <span key={n} className="chip bg-primary-soft">
                        {v}
                      </span>
                    ))}
                  </p>
                </header>
                <div className="space-y-3">
                  {GAME.filter((c) => ['aim', 'rules'].includes(c.key) && g[c.key]).map((c) => (
                    <div key={c.key}>
                      <h4 className="mb-1 font-bold text-muted">{t(c.label)}</h4>
                      <Prose text={g[c.key]} />
                    </div>
                  ))}
                  {g.material && (
                    <p>
                      <span className="font-bold text-muted">{t('fileMaterial')} : </span>
                      {entries(g.material).join(', ')}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Part>
      )}
      <Part title={t('fileMaterial')}>
        <Materials session={session} activity={activity} wanted={gameMaterial(play?.games ?? [])} flat />
      </Part>
    </div>
  )
}

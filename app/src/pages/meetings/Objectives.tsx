import { useEffect, useState, type FormEvent } from 'react'
import type { Term } from '../../activities/term'
import { saveObjectives, watchObjectives, type Audience, type Objective } from '../../data/objectives'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { Refusal, useAction } from '../inventory/LoanPanel'

/** One objective per line, as in a document. Among the chiefs', a line ending with ":" names the chief. */
const written = (items: Objective[]) =>
  items.map((o, i) => (o.who && o.who !== items[i - 1]?.who ? `${i ? '\n' : ''}${o.who} :\n` : '') + o.text).join('\n')

function read(value: string, named: boolean, before: Objective[]) {
  let who = ''
  const items: Objective[] = []
  for (const line of value.split('\n')) {
    const text = line.replace(/^\s*[-•*]\s*/, '').trim()
    if (!text) continue
    if (named && text.endsWith(':')) who = text.slice(0, -1).trim().slice(0, 60)
    // Reviewing comes later: a line left as it was keeps any result already stored.
    else items.push({ who, text: text.slice(0, 200), result: before.find((o) => o.who === who && o.text === text)?.result ?? '' })
  }
  return items
}

type Lists = Partial<Record<Audience, Objective[]>>

/** A trimestre's objectives, read and written like the maîtrise's document. */
export function Objectives({ uid, unitId, year, term, audiences, editable }: {
  uid: string
  unitId: string
  year: number
  term: Term
  audiences: { audience: Audience; heading: string }[]
  editable: boolean
}) {
  const { t } = useI18n()
  const [lists, setLists] = useState<Lists>({})
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<Partial<Record<Audience, string>> | null>(null)
  const { busy, error, run } = useAction()
  const wanted = audiences.map((a) => a.audience).join()

  useEffect(() => {
    const stops = wanted.split(',').map((a) => {
      const audience = a as Audience
      return watchObjectives(unitId, year, term, audience, (items) => setLists((l) => ({ ...l, [audience]: items })), () => setFailed(true))
    })
    return () => stops.forEach((stop) => stop())
  }, [unitId, year, term, wanted])

  const ready = audiences.every((a) => lists[a.audience])
  const store = (audience: Audience, items: Objective[]) => saveObjectives(uid, unitId, year, term, audience, items)
  const edit = () => setDraft(Object.fromEntries(audiences.map((a) => [a.audience, written(lists[a.audience]!)])))

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const ok = await run(() => Promise.all(audiences.map((a) => store(a.audience, read(draft![a.audience] ?? '', a.audience === 'chefs', lists[a.audience]!)))))
    if (ok) setDraft(null)
  }

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4">
        <h2 className="section-title">{t('objTitle')}</h2>
        {editable && ready && !draft && (
          <button type="button" className="text-link" onClick={edit}>
            {t('edit')}
          </button>
        )}
      </div>
      {failed && <p role="alert">{t('genericError')}</p>}

      {draft ? (
        <form className="max-w-2xl" onSubmit={(e) => void save(e)}>
          {audiences.map((a) => (
            <label key={a.audience} className="mb-3 block font-bold">
              {a.heading}
              <textarea
                className={`${field} py-2 leading-relaxed`}
                rows={Math.max(4, (draft[a.audience] ?? '').split('\n').length + 1)}
                maxLength={6000}
                placeholder={t(a.audience === 'chefs' ? 'objHintChefs' : 'objHint')}
                value={draft[a.audience] ?? ''}
                onChange={(e) => setDraft({ ...draft, [a.audience]: e.target.value })}
              />
            </label>
          ))}
          <div className="flex gap-2">
            <button type="submit" className={buttonPrimary} disabled={busy}>
              {t('save')}
            </button>
            <button type="button" className={buttonSecondary} onClick={() => setDraft(null)}>
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <div className="max-w-2xl text-base">
          {audiences.map((a) => {
            const items = lists[a.audience] ?? []
            return (
              <div key={a.audience} className="mb-2 sm:mb-4">
                <h3 className="font-bold">{a.heading} :</h3>
                {items.length === 0 && <p className="pl-4 text-muted">{t('objNone')}</p>}
                {[...new Set(items.map((o) => o.who))].map((who) => (
                  <div key={who} className="pl-4">
                    {who && <h4 className="mt-1 font-bold text-primary">{who} :</h4>}
                    <ul className={who ? 'pl-4' : ''}>
                      {items.map((o, i) =>
                        o.who === who ? (
                          <li key={i} className="flex gap-2 py-0.5">
                            <span aria-hidden="true">–</span>
                            <span className="min-w-0 break-words">{o.text}</span>
                          </li>
                        ) : null,
                      )}
                    </ul>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}
      <Refusal error={error} />
    </section>
  )
}

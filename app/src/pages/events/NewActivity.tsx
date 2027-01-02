import { useEffect, useState, type FormEvent } from 'react'
import { PATROL_TYPES, findType } from '../../activities/model'
import { dayCount } from '../../activities/plan'
import { useTypes } from '../../activities/useKinds'
import { today } from '../../attendance/model'
import { isCp, isManager } from '../../auth/model'
import type { Activity } from '../../data/activities'
import { loadTemplates, type Content, type Template } from '../../data/children'
import { createFrom, PARTS, readContent, type Part } from '../../data/duplicate'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import type { Org } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill } from '../inventory/format'
import { Refusal, useAction, useDay } from '../inventory/LoanPanel'
import { card } from '../Page'
import type { Active } from './shared'
import { TypeOptions } from './TypeOptions'

export type Start = 'blank' | 'template' | 'previous'

const PART_KEYS: Record<Part, MessageKey> = {
  lines: 'actMaterials',
  programme: 'wsProgramme',
  budget: 'dupBudget',
  meals: 'wsMenu',
  documents: 'wsDocuments',
  tasks: 'wsTasks',
}

/** Only what is needed to start; everything else is filled in later, in the workspace. */
export function NewActivity({ session, org, activities, initial, onDone, onCancel }: {
  session: Active
  org: Org
  activities: Activity[]
  initial: Start
  onDone: (id: string) => void
  onCancel: () => void
}) {
  const { language, t } = useI18n()
  const day = useDay()
  const types = useTypes()
  const manager = isManager(session)
  const cp = isCp(session)
  // The Chef de Groupe plans for the whole group only; a CP only the patrouille's camps and days.
  const units = manager ? [] : org.units.filter((u) => u.active && session.access!.unitIds.includes(u.id) && (!cp || u.type === 'Troupe'))
  // A patrouille's camps and days are its CP's to make, and the others are not.
  const mine = (typeId: string) => PATROL_TYPES.includes(typeId) === cp
  const [start, setStart] = useState<Start>(isCp(session) ? 'blank' : initial)
  const [title, setTitle] = useState('')
  const [chosenType, setType] = useState(isCp(session) ? 'journee-patrouille' : 'sortie')
  const [unit, setUnit] = useState<string | null>(null)
  const [subUnitId, setSubUnit] = useState('')
  const [fromDate, setFrom] = useState(today())
  const [toDate, setTo] = useState(today())
  const [sourceId, setSource] = useState('')
  const [preview, setPreview] = useState<Content | null>(null)
  const [parts, setParts] = useState<Part[]>([...PARTS])
  const [templates, setTemplates] = useState<Template[]>([])
  const [templateId, setTemplate] = useState('')
  const { busy, error, run } = useAction()

  useEffect(() => {
    loadTemplates().then(setTemplates, () => {})
  }, [])

  const source = start === 'previous' ? activities.find((a) => a.id === sourceId) : undefined
  const template = start === 'template' ? templates.find((x) => x.id === templateId) : undefined
  const typeId = template?.typeId ?? source?.typeId ?? chosenType
  const type = findType(types, typeId)
  // An empty choice means the whole group, which only a manager may pick.
  const unitId = unit ?? units[0]?.id ?? ''
  const subUnits = org.subUnits.filter((s) => s.active && s.unitId === unitId && (!cp || session.access!.subUnitIds.includes(s.id)))
  const chosenSubUnit = cp ? subUnitId || (subUnits[0]?.id ?? '') : subUnitId

  useEffect(() => {
    setPreview(null)
    if (source) readContent(source, PARTS).then(setPreview, () => {})
  }, [sourceId, start])

  /** A copy keeps its length: choosing the first day moves the last one with it. */
  const move = (next: string, length: number) => {
    setFrom(next)
    const last = new Date(Date.parse(`${next}T00:00:00Z`) + (length - 1) * 86_400_000)
    if (next) setTo(last.toISOString().slice(0, 10))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    let id = ''
    const ok = await run(async () => {
      const content = source ? await readContent(source, parts) : (template?.content ?? null)
      id = await createFrom(
        session.identity.uid,
        {
          title: title.trim() || source?.title || template?.name || type.label[language],
          typeId,
          unitId: unitId || null,
          subUnitId: chosenSubUnit || null,
          fromDate,
          toDate,
          sections: source?.sections ?? type.sections,
          place: source?.place ?? '',
          sourceId: source?.id ?? null,
        },
        content,
      )
    })
    if (ok) onDone(id)
  }

  const missing = (start === 'previous' && !source) || (start === 'template' && !template) || (cp && !chosenSubUnit)

  return (
    <form onSubmit={(e) => void submit(e)} className={`${card} grid gap-3 sm:grid-cols-2`}>
      {cp && units.length === 0 && <p className="sm:col-span-2">{t('actPatrolTroupeOnly')}</p>}
      <div role="group" aria-label={t('dupStart')} className="flex flex-wrap gap-2 sm:col-span-2">
        {([['blank', 'dupBlank'], ['template', 'dupTemplate'], ['previous', 'dupPrevious']] as const).filter(([value]) => !cp || value === 'blank').map(([value, key]) => (
          <button key={value} type="button" aria-pressed={start === value} className={start === value ? buttonPrimary : buttonSecondary} onClick={() => setStart(value)}>
            {t(key)}
          </button>
        ))}
      </div>
      {start === 'template' && (
        <label className="sm:col-span-2">
          {t('dupTemplate')}
          <select required className={field} value={templateId} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">—</option>
            {templates.filter((x) => mine(x.typeId)).map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {findType(types, x.typeId).label[language]}
              </option>
            ))}
          </select>
          {!templates.some((x) => mine(x.typeId)) && <span className="text-muted">{t('dupNoTemplates')}</span>}
        </label>
      )}
      {start === 'previous' && (
        <>
          <label className="sm:col-span-2">
            {t('dupPrevious')}
            <select
              required
              className={field}
              value={sourceId}
              onChange={(e) => {
                setSource(e.target.value)
                const a = activities.find((x) => x.id === e.target.value)
                if (a) {
                  move(fromDate, dayCount(a.fromDate, a.toDate))
                  setUnit(a.unitId && units.some((u) => u.id === a.unitId) ? a.unitId : null)
                  setSubUnit('')
                }
              }}
            >
              <option value="">—</option>
              {[...activities].reverse().filter((a) => mine(a.typeId)).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} ({day(a.fromDate)})
                </option>
              ))}
            </select>
          </label>
          {source && preview && (
            <fieldset className="rounded-xl bg-canvas p-3 sm:col-span-2">
              <legend className="font-semibold">{t('dupChoose')}</legend>
              <div className="flex flex-wrap gap-x-5">
                {PARTS.map((p) => (
                  <label key={p} className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={preview[p].length === 0}
                      checked={parts.includes(p) && preview[p].length > 0}
                      onChange={(e) => setParts(e.target.checked ? [...parts, p] : parts.filter((x) => x !== p))}
                    />
                    {t(PART_KEYS[p])} ({preview[p].length})
                  </label>
                ))}
              </div>
              <p className="text-muted">{t('dupNotCopied')}</p>
              {parts.includes('documents') && preview.documents.length > 0 && <p className="text-muted">{t('dupSameFiles')}</p>}
              {dayCount(fromDate, toDate) < dayCount(source.fromDate, source.toDate) && <p className="font-semibold text-negative">{t('dupShorter')}</p>}
            </fieldset>
          )}
        </>
      )}
      {start === 'blank' && (
        <label>
          {t('plnType')}
          <select className={field} value={chosenType} onChange={(e) => setType(e.target.value)}>
            <TypeOptions types={types.filter((x) => mine(x.id) && x.category !== 'meetings')} />
          </select>
        </label>
      )}
      <label>
        {t('actTitle')}
        <input maxLength={80} className={field} placeholder={source?.title ?? template?.name ?? type.label[language]} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        {t('unit')}
        <select
          className={field}
          value={unitId}
          onChange={(e) => {
            setUnit(e.target.value)
            setSubUnit('')
          }}
        >
          {manager && <option value="">{t('wholeGroup')}</option>}
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      {subUnits.length > 0 && (
        <label>
          {t('subUnits')} ({t('invOptional')})
          <select className={field} value={chosenSubUnit} onChange={(e) => setSubUnit(e.target.value)}>
            {!cp && <option value="">{t('attWholeUnit')}</option>}
            {subUnits.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        {t('invFromDate')}
        <input
          required
          type="date"
          className={field}
          value={fromDate}
          onChange={(e) => {
            if (source) return move(e.target.value, dayCount(source.fromDate, source.toDate))
            setFrom(e.target.value)
            if (e.target.value > toDate) setTo(e.target.value)
          }}
        />
      </label>
      <label>
        {t('invToDate')}
        <input required type="date" min={fromDate} className={field} value={toDate} onChange={(e) => setTo(e.target.value)} />
      </label>
      <Refusal error={error} />
      {!missing && <p className="text-muted sm:col-span-2">{fill(t('dupDays'), { n: String(Math.max(1, dayCount(fromDate, toDate) || 1)) })}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={busy || missing || (!unitId && !manager)}>
          {t('plnCreate')}
        </button>
        <button type="button" className={buttonSecondary} onClick={onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

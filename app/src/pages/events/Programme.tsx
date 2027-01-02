import { useState } from 'react'
import { byTime, conflicts, consolidate, needKey, type Need, type ProgrammeEntry } from '../../activities/plan'
import { useCatalog } from '../../activities/useKinds'
import { useConfig } from '../../config/config'
import { addLine, newActivityId, type Activity } from '../../data/activities'
import { removeRecord, saveRecord } from '../../data/children'
import { useI18n } from '../../i18n/i18n'
import { isDriveUrl } from '../../activities/model'
import type { Item } from '../../inventory/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'
import { fill, quantityField, useQuantity } from '../inventory/format'
import { Refusal, useAction } from '../inventory/LoanPanel'
import { card } from '../Page'
import { RecordForm, useDays } from './fields'
import { preparesActivity, type Active } from './shared'
import { useList } from './useRecords'
import { useStock } from './useStock'
import { Failure, Loading } from '../../layout/States'
import { SwipeRow } from '../../layout/SwipeRow'
import { confirmDelete } from '../../layout/toast'
import { Icon } from '../../layout/Icon'

type Draft = Omit<ProgrammeEntry, 'id'> & { id?: string }
const empty = (day: number, start = '09:00'): Draft => ({
  day, start, end: `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:${start.slice(3)}`,
  typeId: '', title: '', description: '', leads: '', place: '', equipment: [], documentIds: [], notes: '',
})

function EquipmentRows({ rows, items, onChange }: { rows: Need[]; items: Item[]; onChange: (rows: Need[]) => void }) {
  const { t } = useI18n()
  const edit = (i: number, part: Partial<Need>) => onChange(rows.map((r, n) => (n === i ? { ...r, ...part } : r)))
  return (
    <fieldset className="sm:col-span-2">
      <legend className="font-semibold">{t('actMaterials')}</legend>
      {rows.map((row, i) => (
        <div key={i} className="mt-1 flex flex-wrap items-end gap-2">
          <label className="min-w-40 flex-1">
            {t('invPickItem')}
            <select
              className={field}
              value={row.itemId ?? ''}
              onChange={(e) => {
                const item = items.find((x) => x.id === e.target.value)
                edit(i, { itemId: item?.id ?? null, what: item?.name ?? '' })
              }}
            >
              <option value="">{t('invSomethingElse')}</option>
              {items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          {!row.itemId && (
            <label className="min-w-40 flex-1">
              {t('invNeedWhat')}
              <input required maxLength={80} className={field} value={row.what} onChange={(e) => edit(i, { what: e.target.value })} />
            </label>
          )}
          <label className="w-24">
            {t('invQuantity')}
            <input {...quantityField(items.find((x) => x.id === row.itemId)?.measure ?? 'piece')} className={field} value={row.quantity || ''} onChange={(e) => edit(i, { quantity: Number(e.target.value) })} />
          </label>
          <button type="button" className="inline-flex size-12 items-center justify-center self-end rounded-lg text-muted hover:bg-negative-soft hover:text-negative" aria-label={t('actRemove')} onClick={() => onChange(rows.filter((_, n) => n !== i))}>
            <Icon name="trash" className="size-5" />
          </button>
        </div>
      ))}
      {rows.length < 15 && (
        <button type="button" className={`${buttonSecondary} mt-2`} onClick={() => onChange([...rows, { itemId: null, what: '', quantity: 1 }])}>
          {t('prgAddEquipment')}
        </button>
      )}
    </fieldset>
  )
}

export function Programme({ session, activity }: { session: Active; activity: Activity }) {
  const { t } = useI18n()
  const { features } = useConfig()
  const quantity = useQuantity()
  const days = useDays(activity)
  const items = useStock(session)
  const types = useCatalog('programmeTypes')
  const { list, failed } = useList(activity.id, 'programme')
  const documents = useList(activity.id, 'documents').list ?? []
  const [editing, setEditing] = useState<Draft | null>(null)
  const { busy, error, run } = useAction()
  const uid = session.identity.uid
  const prepares = preparesActivity(session, activity)

  if (failed) return <Failure />
  if (!list) return <Loading />

  // Entries left over after the dates were shortened are shown on the last day.
  const entries = list.map((e) => ({ ...e, day: Math.min(e.day, days.length - 1) })).sort(byTime)
  const clashes = conflicts(entries)
  const needs = consolidate(entries, (id) => items.find((i) => i.id === id)?.kind === 'consumable')
  const listed = new Map(activity.lines.map((l) => [needKey(l), l.quantity]))
  const unlisted = needs.filter((n) => !listed.has(needKey(n)))
  const set = (part: Partial<Draft>) => setEditing((d) => d && { ...d, ...part })
  const save = async (draft: Draft) => {
    const equipment = draft.equipment.filter((n) => n.quantity > 0 && n.what.trim())
    if (await run(() => saveRecord(uid, activity.id, 'programme', { ...draft, title: draft.title.trim(), equipment }))) setEditing(null)
  }
  const addToMaterials = () =>
    run(async () => {
      for (const n of unlisted.slice(0, 40 - activity.lines.length)) await addLine(activity.id, { ...n, key: newActivityId().slice(0, 8) })
    })

  const form = editing && (
    <RecordForm
      busy={busy}
      error={error}
      problem={editing.end <= editing.start ? 'prgBadTimes' : null}
      onSubmit={() => editing.end > editing.start && void save(editing)}
      onCancel={() => setEditing(null)}
    >
      <label>
        {t('actTitle')}
        <input required maxLength={80} className={field} value={editing.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        {t('plnType')} ({t('invOptional')})
        <select className={field} value={editing.typeId} onChange={(e) => set({ typeId: e.target.value })}>
          <option value="">—</option>
          {types.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('prgDay')}
        <select className={field} value={editing.day} onChange={(e) => set({ day: Number(e.target.value) })}>
          {days.map((d) => (
            <option key={d.day} value={d.day}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-2">
        <label className="flex-1">
          {t('prgStart')}
          <input required type="time" className={field} value={editing.start} onChange={(e) => set({ start: e.target.value })} />
        </label>
        <label className="flex-1">
          {t('prgEnd')}
          <input required type="time" className={field} value={editing.end} onChange={(e) => set({ end: e.target.value })} />
        </label>
      </div>
      <label>
        {t('wsLeads')}
        <input maxLength={120} className={field} placeholder={t('prgLeadsHint')} value={editing.leads} onChange={(e) => set({ leads: e.target.value })} />
      </label>
      <label>
        {t('actPlace')}
        <input maxLength={80} className={field} value={editing.place} onChange={(e) => set({ place: e.target.value })} />
      </label>
      <label className="sm:col-span-2">
        {t('docNote')}
        <textarea maxLength={1000} rows={3} className={field} value={editing.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
      {features.inventory && <EquipmentRows rows={editing.equipment} items={items} onChange={(equipment) => set({ equipment })} />}
      {documents.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-4 sm:col-span-2">
          <legend className="font-semibold">{t('wsDocuments')}</legend>
          {documents.map((d) => (
            <label key={d.id} className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={editing.documentIds.includes(d.id)}
                onChange={(e) => set({ documentIds: e.target.checked ? [...editing.documentIds, d.id].slice(0, 10) : editing.documentIds.filter((x) => x !== d.id) })}
              />
              {d.title}
            </label>
          ))}
        </fieldset>
      )}
      <label className="sm:col-span-2">
        {t('prgNotes')}
        <input maxLength={500} className={field} value={editing.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
    </RecordForm>
  )

  return (
    <>
      {form}
      {!editing && <Refusal error={error} />}
      {days.map(({ day, label }) => {
        const today = entries.filter((e) => e.day === day)
        return (
          <section key={day} className={card}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold first-letter:uppercase">{label}</h2>
              {prepares && !editing && (
                <button type="button" className={buttonSecondary} onClick={() => setEditing(empty(day, today.at(-1)?.end))}>
                  {t('prgAdd')}
                </button>
              )}
            </div>
            {today.length === 0 && <p className="text-muted">{t('prgEmpty')}</p>}
            <ol>
              {today.map((e) => {
                const clash = clashes[e.id]
                return (
                  <SwipeRow key={e.id} name={e.title} disabled={busy} onEdit={prepares && !editing ? () => setEditing(e) : undefined} onRemove={prepares && !editing ? () => confirmDelete(e.title, run, () => removeRecord(activity.id, 'programme', e.id), () => saveRecord(session.identity.uid, activity.id, 'programme', e)) : undefined} className="grid grid-cols-[4rem_1fr] gap-3 py-2">
                    <span className="font-bold text-primary tabular-nums">
                      {e.start}
                      <span className="block font-normal text-muted">{e.end}</span>
                    </span>
                    <div className={`border-l-4 pl-3 ${clash ? 'border-negative' : 'border-positive'}`}>
                      <strong>{e.title}</strong>
                      <span className="block text-muted">{[types.label(e.typeId), e.place, e.leads].filter(Boolean).join(' · ')}</span>
                      {e.description && <p className="whitespace-pre-line">{e.description}</p>}
                      {e.equipment.length > 0 && (
                        <p className="text-muted">
                          {e.equipment.map((n) => `${n.what} × ${quantity(n.quantity, items.find((i) => i.id === n.itemId)?.measure ?? 'piece')}`).join(', ')}
                        </p>
                      )}
                      {e.notes && <p className="text-muted italic">{e.notes}</p>}
                      {documents
                        .filter((d) => e.documentIds.includes(d.id) && isDriveUrl(d.url))
                        .map((d) => (
                          <a key={d.id} href={d.url} target="_blank" rel="noopener noreferrer" className="mr-3 inline-flex min-h-11 items-center font-semibold text-primary underline">
                            {d.title}
                          </a>
                        ))}
                      {clash && (
                        <p className="font-semibold text-negative">
                          {fill(t('prgOverlap'), { titles: clash.with.join(', ') })}
                          {clash.leads.length > 0 && ` ${fill(t('prgBusy'), { names: clash.leads.join(', ') })}`}
                        </p>
                      )}
                      {prepares && !editing && (
                        <div className="flex flex-wrap gap-x-3">
                          <button type="button" className="pointer-coarse:hidden min-h-11 font-semibold text-primary" onClick={() => setEditing(e)}>
                            {t('edit')}
                          </button>
                          <button type="button" className="min-h-11 font-semibold text-primary" onClick={() => setEditing({ ...e, id: undefined })}>
                            {t('prgCopy')}
                          </button>
                          <button
                            type="button"
                            className="pointer-coarse:hidden min-h-11 font-semibold text-negative"
                            disabled={busy}
                            onClick={() => confirmDelete(e.title, run, () => removeRecord(activity.id, 'programme', e.id), () => saveRecord(session.identity.uid, activity.id, 'programme', e))}
                          >
                            {t('actRemove')}
                          </button>
                        </div>
                      )}
                    </div>
                  </SwipeRow>
                )
              })}
            </ol>
          </section>
        )
      })}
      {features.inventory && needs.length > 0 && (
        <section className={card}>
          <h2 className="mb-1 text-base font-bold">{t('prgNeeds')}</h2>
          <p className="text-muted">{t('prgNeedsHint')}</p>
          <ul>
            {needs.map((n) => {
              const item = items.find((i) => i.id === n.itemId)
              const onList = listed.get(needKey(n))
              return (
                <li key={needKey(n)} className="flex flex-wrap justify-between gap-2 border-t border-line py-2">
                  <strong>
                    {n.what} × {quantity(n.quantity, item?.measure ?? 'piece')}
                  </strong>
                  <span className={onList === undefined || onList < n.quantity ? 'font-semibold text-negative' : 'text-positive'}>
                    {onList === undefined ? t('prgNotListed') : fill(t('prgListed'), { quantity: quantity(onList, item?.measure ?? 'piece') })}
                  </span>
                </li>
              )
            })}
          </ul>
          {prepares && unlisted.length > 0 && (
            <button type="button" className={`${buttonPrimary} mt-2`} disabled={busy || activity.lines.length >= 40} onClick={() => void addToMaterials()}>
              {t('prgToList')}
            </button>
          )}
        </section>
      )}
    </>
  )
}

import { useRef, useState, type FormEvent } from 'react'
import { saveSubUnit, saveUnit } from '../data/org'
import { useI18n } from '../i18n/i18n'
import { toast } from '../layout/toast'
import { buttonPrimary, buttonSecondary, field } from '../pages/AuthScreen'
import { SexIcon } from '../pages/members/SexIcon'
import { BRANCH_NAMES, BRANCHES, fullName, shortName, type Branch } from './branches'
import type { SubUnit, Unit } from './model'

/** A Unité or a sizaine / patrouille / équipe being created or renamed. */
export type Editing = { kind: 'unit'; value: Omit<Unit, 'id'> & { id?: string } } | { kind: 'sub'; value: Omit<SubUnit, 'id'> & { id?: string } }

export function OrgForm({ initial, branch, onDone, onCancel }: {
  initial: Editing
  /** The branch of the Unité a sous-unité belongs to. */
  branch?: Branch
  onDone: () => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const [current, setCurrent] = useState(initial)
  const [failed, setFailed] = useState(false)
  // A second press before the first save ends would create a second unit.
  const saving = useRef(false)

  // The kind (branch, or sizaine/patrouille/équipe) is shown before the name box and saved as part of it.
  const kind = current.kind === 'unit' ? current.value.type : BRANCHES[branch!].subUnit
  const typed = shortName(kind, current.value.name)
  const set = (change: { name?: string; type?: string; sex?: 'M' | 'F' }) => setCurrent({ ...current, value: { ...current.value, ...change } } as Editing)

  const save = async (next: Editing) => {
    if (saving.current) return
    saving.current = true
    setFailed(false)
    try {
      if (next.kind === 'unit') await saveUnit(next.value)
      else await saveSubUnit(next.value)
      toast('saved')
      await onDone()
    } catch {
      setFailed(true)
    }
    saving.current = false
  }

  return (
    <form
      className="my-2 flex flex-wrap items-end gap-3 rounded-lg bg-canvas p-3"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        void save({ ...current, value: { ...current.value, type: kind, name: fullName(kind, typed) } } as Editing)
      }}
    >
      {current.kind === 'unit' && !current.value.id && (
        <label className="min-w-0 flex-1 basis-40">
          {t('grpType')}
          <select className={`${field} bg-white`} value={kind} onChange={(e) => set({ type: e.target.value as Branch, name: typed })}>
            {BRANCH_NAMES.map((b) => (
              <option key={b} value={b}>
                {b} ({BRANCHES[b].ages} {t('grpAges')})
              </option>
            ))}
          </select>
        </label>
      )}
      {current.kind === 'unit' && (
        <fieldset className="flex gap-2">
          {(['M', 'F'] as const).map((sex) => (
            <label key={sex} className="flex min-h-11 min-w-16 items-center justify-center gap-2 rounded-lg border border-line bg-white px-3">
              <input type="radio" name="sex" required checked={current.value.sex === sex} onChange={() => set({ sex })} />
              <SexIcon sex={sex} />
            </label>
          ))}
        </fieldset>
      )}
      <label className="min-w-0 flex-1 basis-40">
        {t('grpName')}
        <span className="flex items-center gap-2">
          <span className="mt-1 font-semibold">{kind}</span>
          <input required maxLength={60} className={`${field} bg-white`} value={typed} onChange={(e) => set({ name: e.target.value })} />
        </span>
      </label>
      <button type="submit" className={buttonPrimary} disabled={!typed.trim()}>
        {t('save')}
      </button>
      <button type="button" className={buttonSecondary} onClick={onCancel}>
        {t('cancel')}
      </button>
      <p role="status" className="basis-full font-semibold empty:hidden">
        {failed && t('genericError')}
      </p>
    </form>
  )
}

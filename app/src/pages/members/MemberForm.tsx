import { useState, type FormEvent } from 'react'
import type { MemberFields } from '../../data/members'
import { useI18n } from '../../i18n/i18n'
import { BRANCHES } from '../../members/branches'
import type { Org } from '../../members/model'
import { buttonPrimary, buttonSecondary, field } from '../AuthScreen'

export function MemberForm(props: {
  org: Org
  /** Units the signed-in person may put a member in. */
  allowed: (unitId: string) => boolean
  initial?: MemberFields
  /** For those who may change only part of a record: a CP the names, the Chef de Groupe the placement. */
  only?: 'name' | 'placement'
  onSubmit: (member: MemberFields) => void | Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useI18n()
  const units = props.org.units.filter((u) => props.allowed(u.id) && (u.active || u.id === props.initial?.unitId))
  const [member, setMember] = useState<MemberFields>(
    props.initial ?? { firstName: '', lastName: '', unitId: units[0]?.id ?? '', subUnitId: null, joinedAt: null, active: true },
  )
  const [busy, setBusy] = useState(false)
  const set = (change: Partial<MemberFields>) => setMember((m) => ({ ...m, ...change }))
  const subUnits = props.org.subUnits.filter((s) => s.unitId === member.unitId && (s.active || s.id === member.subUnitId))
  const branch = props.org.units.find((u) => u.id === member.unitId)?.type
  const valid = member.firstName.trim() && member.lastName.trim() && member.unitId

  return (
    <form
      className="grid gap-3 text-sm sm:grid-cols-2"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        if (!valid || busy) return
        setBusy(true)
        void Promise.resolve(props.onSubmit(member)).finally(() => setBusy(false))
      }}
    >
      {props.only !== 'placement' && (
      <>
      <label>
        {t('mbrFirstName')}
        <input required maxLength={60} className={field} value={member.firstName} onChange={(e) => set({ firstName: e.target.value })} />
      </label>
      <label>
        {t('mbrLastName')}
        <input required maxLength={60} className={field} value={member.lastName} onChange={(e) => set({ lastName: e.target.value })} />
      </label>
      </>
      )}
      {props.only !== 'name' && (
      <>
      <label>
        {t('unit')}
        <select className={field} value={member.unitId} onChange={(e) => set({ unitId: e.target.value, subUnitId: null })}>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} {u.sex === 'M' ? '♂' : '♀'}
            </option>
          ))}
        </select>
      </label>
      <label>
        {branch ? BRANCHES[branch].subUnit : t('subUnits')}
        <select className={field} value={member.subUnitId ?? ''} onChange={(e) => set({ subUnitId: e.target.value || null })}>
          <option value="">{t('mbrNoSubUnit')}</option>
          {subUnits.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      </>
      )}
      {props.only !== 'placement' && (
      <label>
        {t('mbrJoined')}
        <input type="date" className={field} value={member.joinedAt ?? ''} onChange={(e) => set({ joinedAt: e.target.value || null })} />
      </label>
      )}
      <div className="flex items-end gap-2 sm:col-span-2">
        <button type="submit" className={buttonPrimary} disabled={!valid || busy}>
          {t('save')}
        </button>
        <button type="button" className={buttonSecondary} onClick={props.onCancel}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

import { toast, confirmDelete } from '../../layout/toast'
import { useCallback, useEffect, useState } from 'react'
import { ACTIVITY_TYPES, CORE_SECTIONS, mergeTypes, SECTION_KEYS, SECTIONS, type ActivityType } from '../../activities/model'
import { useCategories } from '../../activities/useKinds'
import { loadAssets, type Asset } from '../../data/assets'
import { loadTemplates, loadTypes, removeTemplate, saveType, type Template } from '../../data/children'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { Card, Check, Select, Text } from './ui'

type Draft = Omit<ActivityType, 'id'> & { id?: string }

/** Types of activity, their default sections and cover picture, and the saved templates. Saved at once. */
export function ActivityTypes() {
  const { language, t } = useI18n()
  const categories = useCategories()
  const [types, setTypes] = useState<ActivityType[]>(ACTIVITY_TYPES)
  const [templates, setTemplates] = useState<Template[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [editing, setEditing] = useState<Draft | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(
    () =>
      Promise.all([loadTypes(), loadTemplates(), loadAssets()]).then(
        ([stored, saved, images]) => {
          setTypes(mergeTypes(stored))
          setTemplates(saved)
          setAssets(images.filter((a) => a.active))
        },
        () => setMessage('cfgFailed'),
      ),
    [],
  )
  useEffect(() => void reload(), [reload])

  const run = async (action: () => Promise<unknown>) => {
    setMessage(null)
    try {
      await action()
      setEditing(null)
      await reload()
      toast('saved')
      return true
    } catch {
      setMessage('cfgFailed')
      return false
    }
  }
  const set = (part: Partial<Draft>) => setEditing((d) => d && { ...d, ...part })
  const category = (id: string) => categories.find((c) => c.id === id)?.label ?? id

  return (
    <>
      <p role="status" className="mb-2 text-sm font-semibold empty:hidden">
        {message && t(message)}
      </p>
      <Card title={t('typTypes')}>
        <p className="mb-2 text-muted">{t('typHelp')}</p>
        {editing ? (
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => saveType(editing))
            }}
          >
            {(['fr', 'en'] as const).map((l) => (
              <Text key={l} label={l.toUpperCase()} lang={l} value={editing.label[l]} onChange={(v) => set({ label: { ...editing.label, [l]: v } })} />
            ))}
            <Select label={t('plnCategory')} value={editing.category} options={categories.map((c) => [c.id, c.label])} onChange={(v) => set({ category: v })} />
            <Select
              label={t('typCover')}
              value={editing.cover}
              options={[['', '—'], ...assets.map((a): [string, string] => [`upload:${a.id}`, a.name])]}
              onChange={(cover) => set({ cover })}
            />
            <fieldset className="flex w-full flex-wrap gap-x-4">
              <legend className="text-muted">{t('wsSections')}</legend>
              {SECTIONS.map((s) => (
                <Check
                  key={s}
                  label={t(SECTION_KEYS[s])}
                  checked={CORE_SECTIONS.includes(s) || editing.sections.includes(s)}
                  onChange={(on) => !CORE_SECTIONS.includes(s) && set({ sections: SECTIONS.filter((x) => (x === s ? on : editing.sections.includes(x))) })}
                />
              ))}
            </fieldset>
            <button type="submit" className={buttonPrimary} disabled={!editing.label.fr.trim() || !editing.label.en.trim()}>
              {t('save')}
            </button>
            <button type="button" className={buttonSecondary} onClick={() => setEditing(null)}>
              {t('cancel')}
            </button>
          </form>
        ) : (
          <button
            type="button"
            className={buttonSecondary}
            onClick={() =>
              setEditing({ label: { fr: '', en: '' }, category: 'camps', sections: [...CORE_SECTIONS], cover: '', order: Math.max(...types.map((x) => x.order)) + 1, active: true })
            }
          >
            {t('cfgAddEntry')}
          </button>
        )}
        <ul className="mt-3">
          {types.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
              <span className={x.active ? '' : 'text-muted line-through'}>
                <strong>{x.label[language]}</strong> · {category(x.category)}
              </span>
              <span className="flex gap-2">
                <button type="button" className={buttonSecondary} onClick={() => setEditing(x)}>
                  {t('edit')}
                </button>
                <button type="button" className={buttonSecondary} onClick={() => void run(() => saveType({ ...x, active: !x.active }))}>
                  {t(x.active ? 'cfgRetire' : 'cfgRestore')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={t('typTemplates')}>
        <p className="mb-2 text-muted">{t('typTemplatesHelp')}</p>
        <ul>
          {templates.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
              <span>
                <strong>{x.name}</strong> · {types.find((y) => y.id === x.typeId)?.label[language]}
              </span>
              <button type="button" className="btn-danger" onClick={() => confirmDelete(x.name, run, () => removeTemplate(x.id))}>
                {t('actRemove')}
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}

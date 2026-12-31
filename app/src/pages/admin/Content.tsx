import { toast } from '../../layout/toast'
import { useCallback, useEffect, useState } from 'react'
import { CATALOG_IDS, loadEntries, loadStarterEntries, saveEntry, type CatalogId, type Entry } from '../../data/catalogs'
import { en } from '../../i18n/en'
import { fr, type MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { EDITABLE_KEYS, SHARED_TITLES } from '../../i18n/keys'
import { BRANCH_NAMES } from '../../members/branches'
import { buttonPrimary, buttonSecondary } from '../AuthScreen'
import { useDraft } from './draft'
import { Card, Select, Text } from './ui'
import { Loading } from '../../layout/States'

function Texts() {
  const { draft, edit } = useDraft()
  const { t } = useI18n()
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const matches = EDITABLE_KEYS.filter((k) =>
    needle
      ? [fr[k], en[k], draft.text.fr[k], draft.text.en[k]].some((v) => v?.toLowerCase().includes(needle))
      : SHARED_TITLES.includes(k) || k in draft.text.fr || k in draft.text.en,
  ).slice(0, 12)

  const set = (languages: ('fr' | 'en')[], key: MessageKey, value: string) =>
    edit((c) => {
      for (const l of languages) {
        if (value) c.text[l][key] = value
        else delete c.text[l][key]
      }
    })

  return (
    <Card title={t('cfgTexts')}>
      <Text label={t('cfgSearch')} value={search} onChange={setSearch} />
      {matches.map((key) => (
        <fieldset key={key} className="border-t border-line py-3">
          <legend className="text-muted">
            {t('cfgOriginal')} : {fr[key]} / {en[key]}
          </legend>
          {SHARED_TITLES.includes(key) ? (
            <Text label={t('cfgSharedTitle')} value={draft.text.fr[key] ?? ''} onChange={(v) => set(['fr', 'en'], key, v)} />
          ) : (
            <div className="flex flex-wrap gap-3">
              {(['fr', 'en'] as const).map((l) => (
                <Text key={l} label={l.toUpperCase()} lang={l} maxLength={200} value={draft.text[l][key] ?? ''} onChange={(v) => set([l], key, v)} />
              ))}
            </div>
          )}
        </fieldset>
      ))}
    </Card>
  )
}

function Catalogs() {
  const { language, t } = useI18n()
  const [catalog, setCatalog] = useState<CatalogId>('inventoryCategories')
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [editing, setEditing] = useState<(Omit<Entry, 'id'> & { id?: string }) | null>(null)
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(() => loadEntries(catalog).then(setEntries, () => setMessage('cfgFailed')), [catalog])
  useEffect(() => {
    setEntries(null)
    setEditing(null)
    void reload()
  }, [reload])

  const run = async (action: () => Promise<unknown>) => {
    setMessage(null)
    try {
      await action()
      setEditing(null)
      await reload()
      toast('saved')
    } catch {
      setMessage('cfgFailed')
    }
  }
  const nextOrder = Math.max(-1, ...(entries ?? []).map((e) => e.order)) + 1

  return (
    <Card title={t('cfgCatalogs')}>
      <p className="mb-3 text-muted">{t('cfgCatalogNote')}</p>
      <Select label={t('cfgCatalog')} value={catalog} options={CATALOG_IDS.map((id) => [id, t(`cfg_${id}`)])} onChange={setCatalog} />
      <p role="status" className="my-2 font-semibold empty:hidden">
        {message && t(message)}
      </p>
      {!entries ? (
        <Loading />
      ) : (
        <ul>
          {entries.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
              <span className={e.active ? '' : 'text-muted line-through'}>{e.label[language]}</span>
              <span className="flex gap-2">
                <button type="button" className={buttonSecondary} onClick={() => setEditing(e)}>
                  {t('edit')}
                </button>
                <button type="button" className={buttonSecondary} onClick={() => void run(() => saveEntry(catalog, { ...e, active: !e.active }))}>
                  {t(e.active ? 'cfgRetire' : 'cfgRestore')}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {editing ? (
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void run(() => saveEntry(catalog, editing))
          }}
        >
          {(['fr', 'en'] as const).map((l) => (
            <Text key={l} label={l.toUpperCase()} lang={l} value={editing.label[l]} onChange={(v) => setEditing({ ...editing, label: { ...editing.label, [l]: v } })} />
          ))}
          {(catalog === 'milestones' || catalog === 'badges') && (
            <fieldset className="flex w-full flex-wrap gap-3">
              <legend className="text-muted">{t('prgBranches')}</legend>
              {BRANCH_NAMES.map((branch) => (
                <label key={branch} className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editing.applicableUnitTypes.includes(branch)}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        applicableUnitTypes: e.target.checked
                          ? [...editing.applicableUnitTypes, branch]
                          : editing.applicableUnitTypes.filter((b) => b !== branch),
                      })
                    }
                  />
                  {branch}
                </label>
              ))}
            </fieldset>
          )}
          <button type="submit" className={buttonPrimary} disabled={!editing.label.fr.trim() || !editing.label.en.trim()}>
            {t('save')}
          </button>
          <button type="button" className={buttonSecondary} onClick={() => setEditing(null)}>
            {t('cancel')}
          </button>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className={buttonSecondary}
            disabled={!entries}
            onClick={() => setEditing({ label: { fr: '', en: '' }, applicableUnitTypes: [], order: nextOrder, active: true })}
          >
            {t('cfgAddEntry')}
          </button>
          {entries?.length === 0 && (
            <button type="button" className={buttonSecondary} onClick={() => void run(() => loadStarterEntries(catalog))}>
              {t('cfgStarter')}
            </button>
          )}
        </div>
      )}
    </Card>
  )
}

export function Content() {
  return (
    <>
      <Texts />
      <Catalogs />
    </>
  )
}

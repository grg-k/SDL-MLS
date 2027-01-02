import { useEffect, useState } from 'react'
import { loadEntries, type CatalogId, type Entry } from '../data/catalogs'
import { loadTypes } from '../data/children'
import { useI18n } from '../i18n/i18n'
import { ACTIVITY_TYPES, CATEGORIES, CATEGORY_KEYS, mergeTypes } from './model'

/** Several parts of one page ask for the same list at once: they share the one read. */
const pending = new Map<string, Promise<unknown>>()
function shared<T>(key: string, load: () => Promise<T>) {
  let read = pending.get(key) as Promise<T> | undefined
  if (!read) pending.set(key, (read = load().finally(() => pending.delete(key))))
  return read
}

/** Built-in types with the owner's changes. The built-in ones show while loading. */
export function useTypes() {
  const [types, setTypes] = useState(ACTIVITY_TYPES)
  useEffect(() => {
    shared('types', loadTypes).then((stored) => setTypes(mergeTypes(stored)), () => {})
  }, [])
  return types
}

export function useCatalog(catalog: CatalogId) {
  const [entries, setEntries] = useState<Entry[]>([])
  const { language } = useI18n()
  useEffect(() => {
    shared(catalog, () => loadEntries(catalog)).then(setEntries, () => {})
  }, [catalog])
  return {
    entries,
    options: entries.filter((e) => e.active).map((e) => ({ id: e.id, label: e.label[language] })),
    label: (id: string) => entries.find((e) => e.id === id)?.label[language] ?? '',
  }
}

/** The three built-in categories, plus any the owner added. */
export function useCategories() {
  const { t } = useI18n()
  const extra = useCatalog('activityCategories')
  return [...CATEGORIES.map((id) => ({ id: id as string, label: t(CATEGORY_KEYS[id]) })), ...extra.options]
}

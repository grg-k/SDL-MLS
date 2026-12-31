import { isCp } from '../../auth/model'
import { useEffect, useState } from 'react'
import { useConfig } from '../../config/config'
import { loadLendable, watchItems } from '../../data/inventory'
import type { Item } from '../../inventory/model'
import type { Active } from './shared'

/** The inventory items this person may see, for picking and comparing. Never changes stock. */
export function useStock(session: Active) {
  const { features } = useConfig()
  const [own, setOwn] = useState<Item[]>([])
  const [lendable, setLendable] = useState<Item[]>([])
  useEffect(() => {
    if (!features.inventory) return
    if (!isCp(session)) loadLendable().then(setLendable, () => {})
    return watchItems(session, (items) => setOwn(items.filter((i) => !i.subUnitId)), () => {})
  }, [session, features.inventory])
  return [...new Map([...lendable, ...own].map((i) => [i.id, i])).values()].filter((i) => i.active)
}

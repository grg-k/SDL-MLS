import { useEffect, useState } from 'react'
import { watchRecords, type Kind, type Kinds } from '../../data/children'

/** Follows one kind of record of an activity. Null while loading. */
export function useList<K extends Kind>(activityId: string, kind: K, enabled = true) {
  const [list, setList] = useState<Kinds[K][] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setList(null)
    setFailed(false)
    if (enabled) return watchRecords(activityId, kind, setList, () => setFailed(true))
  }, [activityId, kind, enabled])
  return { list, failed }
}

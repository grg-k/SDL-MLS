import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect } from 'react'
import { useAuth } from '../auth/context'
import { db, isConfigured } from '../firebase/app'
import { defaultConfig, resolveConfig, useConfigStore } from './config'

/** Keeps the app on the published settings: everything for approved leaders, brand only before that. */
export function ConfigSync() {
  const approved = useAuth().session.status === 'active'
  const { setPublished, setPreview } = useConfigStore()

  useEffect(() => {
    if (!isConfigured) return
    if (!approved) setPreview(null)
    return onSnapshot(
      doc(db, 'platformConfig', approved ? 'runtime' : 'public'),
      (snapshot) => {
        const data = snapshot.data({ serverTimestamps: 'estimate' })
        if (!data) return setPublished(defaultConfig, null)
        const stored = approved
          ? data.configuration
          : { ...defaultConfig, brand: data.brand, appearance: data.appearance }
        setPublished(resolveConfig(stored), data.revisionId)
      },
      () => setPublished(defaultConfig, null),
    )
  }, [approved, setPublished, setPreview])

  return null
}

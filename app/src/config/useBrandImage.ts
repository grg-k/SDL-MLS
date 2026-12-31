import { doc, getDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../firebase/app'
import { useI18n } from '../i18n/i18n'
import { defaultConfig, useConfig } from './config'
import { STATIC_ASSETS } from './staticAssets'

export type BrandSlot = 'crest' | 'wordmark' | 'affiliate'

// Uploaded images never change once created, so one read per visit is enough.
const cache = new Map<string, Promise<string | null>>()

function load(id: string) {
  let pending = cache.get(id)
  if (!pending) {
    pending = getDoc(doc(db, 'platformAssets', id)).then(
      (s) => (s.data()?.data as string | undefined) ?? null,
      () => null,
    )
    cache.set(id, pending)
  }
  return pending
}

const staticPath = (ref: string) => STATIC_ASSETS[ref.slice(7) as keyof typeof STATIC_ASSETS]

export function useBrandImage(slot: BrandSlot) {
  const { brand } = useConfig()
  const { language } = useI18n()
  const { ref, alt } = brand[slot]
  const isUpload = ref.startsWith('upload:')
  const [uploaded, setUploaded] = useState<{ ref: string; src: string } | null>(null)

  useEffect(() => {
    if (!isUpload) return
    let current = true
    // A retired or missing upload falls back to the shipped image.
    void load(ref.slice(7)).then(
      (src) => current && setUploaded({ ref, src: src ?? staticPath(defaultConfig.brand[slot].ref)! }),
    )
    return () => {
      current = false
    }
  }, [ref, isUpload, slot])

  const src = isUpload ? (uploaded?.ref === ref ? uploaded.src : null) : staticPath(ref)
  return { src: src ?? null, alt: alt[language] }
}

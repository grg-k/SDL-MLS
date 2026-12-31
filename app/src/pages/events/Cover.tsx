import { doc, getDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from '../../firebase/app'

const cache = new Map<string, Promise<string>>()
const load = (ref: string) => {
  let pending = cache.get(ref)
  if (!pending) {
    pending = getDoc(doc(db, 'platformAssets', ref.slice(7))).then(
      (s) => (s.data()?.data as string | undefined) ?? '',
      () => '',
    )
    cache.set(ref, pending)
  }
  return pending
}

/** The picture an owner chose for a type of activity, if any. */
export function Cover({ cover, className }: { cover: string; className: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    setSrc('')
    if (cover.startsWith('upload:')) void load(cover).then(setSrc)
  }, [cover])
  return src ? <img src={src} alt="" className={className} /> : null
}

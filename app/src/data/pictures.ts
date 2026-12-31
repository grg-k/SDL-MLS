// Photographs that only signed-in, approved leaders may open: group, unit and
// announcement pictures. Brand logos stay in platformAssets, which the sign-in page reads.
import { collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'
import { ImageError, prepare } from './assets'

const path = `groups/${GROUP_ID}/pictures`
const cache = new Map<string, Promise<string>>()

/** The caller must have asked for confirmation that everyone shown agreed. */
export async function uploadPicture(uid: string, file: File, consent: boolean): Promise<string> {
  if (!consent) throw new ImageError('type')
  // Wider than a logo, still within the same size limit.
  const { blob, width, height } = await prepare(file, [[1600, 0.82], [1400, 0.75], [1200, 0.7], [900, 0.65]])
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const ref = doc(collection(db, path))
  await setDoc(ref, { data, sizeBytes: blob.size, width, height, consent: true, createdBy: uid, createdAt: serverTimestamp() })
  return ref.id
}

export const removePicture = (id: string) => deleteDoc(doc(db, path, id))

/** Pictures never change once stored, so each is read once per visit. */
export function usePicture(id: string | undefined): string {
  const [src, setSrc] = useState({ id: '', data: '' })
  useEffect(() => {
    if (!id) return
    let current = true
    let pending = cache.get(id)
    if (!pending) {
      pending = getDoc(doc(db, path, id)).then(
        (d) => (d.data()?.data as string) ?? '',
        () => (cache.delete(id), ''),
      )
      cache.set(id, pending)
    }
    void pending.then((data) => current && setSrc({ id, data }))
    return () => {
      current = false
    }
  }, [id])
  return id && src.id === id ? src.data : ''
}

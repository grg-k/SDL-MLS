import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase/app'
import { ImageError } from './assets'
import { inventoryPath } from './inventoryOps'

/** Characters of the stored picture; the rules refuse anything longer. */
const MAX_LENGTH = 60000

const photoRef = (itemId: string) => doc(db, inventoryPath, itemId, 'photo', 'main')

export async function loadPhoto(itemId: string): Promise<string | null> {
  return (await getDoc(photoRef(itemId))).data()?.data ?? null
}

/**
 * Redraws the picture small before storing it in the database (file storage needs a
 * paid plan). Redrawing also checks it is an image and drops hidden data such as GPS.
 */
export async function savePhoto(uid: string, itemId: string, file: File) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ImageError('type')
  })
  for (const [maxSide, quality] of [[640, 0.75], [480, 0.7], [360, 0.6], [240, 0.5]] as const) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    // Browsers that cannot write WebP answer with PNG, which the rules refuse.
    let data = canvas.toDataURL('image/webp', quality)
    if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality)
    if (data.length <= MAX_LENGTH) {
      await setDoc(photoRef(itemId), { data, updatedBy: uid, updatedAt: serverTimestamp() })
      return data
    }
  }
  throw new ImageError('size')
}

export const removePhoto = (itemId: string) => deleteDoc(photoRef(itemId))

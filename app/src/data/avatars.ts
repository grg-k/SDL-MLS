// A leader's own profile picture, one per account.
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { GROUP_ID } from '../auth/model'
import { db } from '../firebase/app'
import { ImageError } from './assets'

/** Characters of the stored picture; the rules refuse anything longer. */
const MAX_LENGTH = 60000

const avatarRef = (uid: string) => doc(db, `groups/${GROUP_ID}/avatars`, uid)

/** The picture, or '' when there is none. Follows the database, so the top bar changes at once. */
export function useAvatar(uid: string): string {
  const [shown, setShown] = useState({ uid: '', data: '' })
  useEffect(
    () =>
      onSnapshot(
        avatarRef(uid),
        (d) => setShown({ uid, data: (d.data()?.data as string) ?? '' }),
        () => setShown({ uid, data: '' }),
      ),
    [uid],
  )
  return shown.uid === uid ? shown.data : ''
}

/**
 * Cuts the middle square out and redraws it small. Redrawing also checks it is an image and
 * drops hidden data such as where the photograph was taken.
 */
export async function saveAvatar(uid: string, file: File) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new ImageError('type')
  })
  const side = Math.min(bitmap.width, bitmap.height)
  for (const [size, quality] of [[320, 0.8], [256, 0.75], [192, 0.65], [128, 0.6]] as const) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
    // Browsers that cannot write WebP answer with PNG, which the rules refuse.
    let data = canvas.toDataURL('image/webp', quality)
    if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality)
    if (data.length <= MAX_LENGTH) return setDoc(avatarRef(uid), { data, updatedAt: serverTimestamp() })
  }
  throw new ImageError('size')
}

export const removeAvatar = (uid: string) => deleteDoc(avatarRef(uid))

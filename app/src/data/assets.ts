import { collection, doc, getDocs, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/app'

export const MAX_BYTES = 150 * 1024
export const BUDGET_BYTES = 10 * 1024 * 1024
const TYPES = ['image/png', 'image/jpeg', 'image/webp']

export interface Asset {
  id: string
  name: string
  data: string
  sizeBytes: number
  width: number
  height: number
  active: boolean
}

export async function loadAssets(): Promise<Asset[]> {
  const snapshot = await getDocs(collection(db, 'platformAssets'))
  return snapshot.docs.map((d) => ({ ...(d.data() as Omit<Asset, 'id'>), id: d.id }))
}

export class ImageError extends Error {
  constructor(public reason: 'type' | 'size' | 'budget') {
    super(reason)
  }
}

/**
 * Redraws the picture before storing it: this checks it really is an image,
 * shrinks it and drops hidden metadata such as GPS position.
 */
export async function prepare(file: File, steps: readonly (readonly [number, number])[] = [[1200, 0.92], [800, 0.85], [500, 0.8]]) {
  if (!TYPES.includes(file.type) || file.size > 8 * 1024 * 1024) throw new ImageError('type')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new ImageError('type')
  })
  for (const [maxSide, quality] of steps) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
    if (blob && blob.size <= MAX_BYTES) return { blob, width: canvas.width, height: canvas.height }
  }
  throw new ImageError('size')
}

export async function uploadAsset(file: File, existing: Asset[]) {
  const { blob, width, height } = await prepare(file)
  const used = existing.filter((a) => a.active).reduce((sum, a) => sum + a.sizeBytes, 0)
  if (used + blob.size > BUDGET_BYTES) throw new ImageError('budget')
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  await setDoc(doc(collection(db, 'platformAssets')), {
    name: file.name.slice(0, 80),
    mime: blob.type,
    data,
    sizeBytes: blob.size,
    width,
    height,
    active: true,
  })
}

export const setAssetActive = (id: string, active: boolean) => updateDoc(doc(db, 'platformAssets', id), { active })

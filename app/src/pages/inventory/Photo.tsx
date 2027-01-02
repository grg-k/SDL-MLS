import { useEffect, useState } from 'react'
import { ImageError } from '../../data/assets'
import { loadPhoto, removePhoto, savePhoto } from '../../data/photos'
import { useI18n } from '../../i18n/i18n'
import { buttonSecondary } from '../AuthScreen'
import { ask } from '../../layout/Confirm'
import { toast } from '../../layout/toast'

/** The item's picture, and for its managers a way to take or replace it. */
export function Photo({ itemId, name, uid, editable }: { itemId: string; name: string; uid: string; editable: boolean }) {
  const { t } = useI18n()
  const [data, setData] = useState<string | null>(null)
  const [state, setState] = useState<'' | 'busy' | 'failed'>('')

  useEffect(() => {
    // A missing picture is not a problem worth showing.
    loadPhoto(itemId).then(setData, () => setData(null))
  }, [itemId])

  const run = async (action: () => Promise<string | null>) => {
    setState('busy')
    try {
      setData(await action())
      setState('')
    } catch (error) {
      console.warn(error instanceof ImageError ? `Photo refused: ${error.reason}` : error)
      setState('failed')
    }
  }

  return (
    <>
      {data && <img src={data} alt={name} className="mb-3 max-h-64 w-full rounded-xl object-contain" />}
      {editable && (
        <div className="mb-3 flex flex-wrap gap-2">
          {/* On a phone this offers the camera as well as the gallery. */}
          <label className={`${buttonSecondary} cursor-pointer content-center focus-within:ring-2`}>
            {t(data ? 'invPhotoChange' : 'invPhotoAdd')}
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={state === 'busy'}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void run(() => savePhoto(uid, itemId, file))
              }}
            />
          </label>
          {data && (
            <button type="button" className={buttonSecondary} disabled={state === 'busy'} onClick={() =>
              void ask('', { name, danger: true }).then(async (yes) => {
                if (!yes) return
                await run(() => removePhoto(itemId).then(() => (toast('removed', { name }), null)))
              })
            }>
              {t('invPhotoRemove')}
            </button>
          )}
        </div>
      )}
      <p role="alert" className="font-semibold text-negative empty:hidden">
        {state === 'failed' && t('invPhotoFailed')}
      </p>
    </>
  )
}

import { toast } from '../../layout/toast'
import { useCallback, useEffect, useState } from 'react'
import { useConfigStore } from '../../config/config'
import { STATIC_ASSETS } from '../../config/staticAssets'
import { ImageError, loadAssets, setAssetActive, uploadAsset, type Asset } from '../../data/assets'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import { buttonSecondary } from '../AuthScreen'
import { useDraft } from './draft'
import { Card, Select, Text } from './ui'

const SLOTS = [['crest', 'cfgCrest'], ['wordmark', 'cfgWordmark'], ['affiliate', 'cfgAffiliate']] as const
const ERRORS = { type: 'cfgBadType', size: 'cfgTooBig', budget: 'cfgNoSpace' } as const

export function Media() {
  const { draft, edit } = useDraft()
  const { published } = useConfigStore()
  const { t } = useI18n()
  const [assets, setAssets] = useState<Asset[]>([])
  const [message, setMessage] = useState<MessageKey | null>(null)

  const reload = useCallback(() => loadAssets().then(setAssets, () => setMessage('cfgFailed')), [])
  useEffect(() => void reload(), [reload])

  const options: [string, string][] = [
    ...Object.keys(STATIC_ASSETS).map((id): [string, string] => [`static:${id}`, id]),
    ...assets.filter((a) => a.active).map((a): [string, string] => [`upload:${a.id}`, a.name]),
  ]
  const source = (ref: string) =>
    ref.startsWith('upload:')
      ? assets.find((a) => `upload:${a.id}` === ref)?.data
      : STATIC_ASSETS[ref.slice(7) as keyof typeof STATIC_ASSETS]
  const inUse = (id: string) => SLOTS.some(([s]) => [draft, published].some((c) => c.brand[s].ref === `upload:${id}`))

  const run = async (action: () => Promise<unknown>) => {
    setMessage(null)
    try {
      await action()
      await reload()
      toast('saved')
    } catch (error) {
      setMessage(error instanceof ImageError ? ERRORS[error.reason] : 'cfgFailed')
    }
  }

  return (
    <>
      <Card title={t('cfgBrandImages')}>
        {SLOTS.map(([slot, label]) => {
          const image = draft.brand[slot]
          return (
            <fieldset key={slot} className="border-t border-line py-4 first:border-t-0">
              <legend className="font-bold">{t(label)}</legend>
              <div className="flex flex-wrap items-end gap-3">
                <img src={source(image.ref)} alt="" className="h-20 w-28 rounded-lg bg-canvas object-contain p-1" />
                <Select label={t('cfgImage')} value={image.ref} options={options} onChange={(v) => edit((c) => (c.brand[slot].ref = v))} />
                {(['fr', 'en'] as const).map((l) => (
                  <Text key={l} label={`${t('cfgAltText')} ${l.toUpperCase()}`} lang={l} value={image.alt[l]} onChange={(v) => edit((c) => (c.brand[slot].alt[l] = v))} />
                ))}
              </div>
            </fieldset>
          )
        })}
      </Card>

      <Card title={t('cfgLibrary')}>
        <p className="mb-2 text-muted">{t('cfgUploadHelp')}</p>
        <label className="block">
          {t('cfgUpload')}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="mt-1 block min-h-11 w-full"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void run(() => uploadAsset(file, assets))
            }}
          />
        </label>
        <p role="status" className="font-semibold empty:hidden">
          {message && t(message)}
        </p>
        <ul>
          {assets.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
              <img src={a.data} alt="" className="h-14 w-20 rounded-lg bg-canvas object-contain p-1" />
              <div className="min-w-0 flex-1">
                <strong className="block break-all">{a.name}</strong>
                <span className="text-muted">
                  {a.width}×{a.height} · {Math.ceil(a.sizeBytes / 1024)} KB
                </span>
              </div>
              {inUse(a.id) ? (
                <span className="text-muted">{t('cfgInUse')}</span>
              ) : (
                <button type="button" className={buttonSecondary} onClick={() => void run(() => setAssetActive(a.id, !a.active))}>
                  {t(a.active ? 'cfgRetire' : 'cfgRestore')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}

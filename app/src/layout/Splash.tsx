import { STATIC_ASSETS } from '../config/staticAssets'
import { useBrandImage } from '../config/useBrandImage'
import { useI18n } from '../i18n/i18n'

/** Shown while the site itself is starting: the group crest, with a light circling its yellow border. */
export function Splash() {
  const { t } = useI18n()
  const { src } = useBrandImage('crest')
  return (
    <div role="status" className="splash">
      <span className="sr-only">{t('loading')}</span>
      {src && (
        <div aria-hidden="true" className="splash-logo">
          <img src={src} alt="" />
          {/* The mask is the shipped crest's border, so an uploaded crest is shown without it. */}
          {src === STATIC_ASSETS['group-crest'] && <div className="splash-sweep" />}
        </div>
      )}
    </div>
  )
}

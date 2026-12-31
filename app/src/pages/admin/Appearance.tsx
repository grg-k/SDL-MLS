import { defaultConfig } from '../../config/config'
import { useI18n } from '../../i18n/i18n'
import { contrast, onColor } from '../../theme/color'
import { buttonSecondary, field } from '../AuthScreen'
import { useDraft } from './draft'
import { Card, Check, Reorder, Select, Text } from './ui'

const COLOURS = [
  ['primary', 'cfgPrimary'],
  ['positive', 'cfgPositive'],
  ['accent', 'cfgAccent'],
  ['negative', 'cfgNegative'],
] as const

export function Appearance() {
  const { draft, edit } = useDraft()
  const { t } = useI18n()
  const { appearance, dashboard, brand } = draft

  return (
    <>
      <Card title={t('cfgSiteName')}>
        <div className="flex flex-wrap gap-3">
          {(['fr', 'en'] as const).map((l) => (
            <Text key={l} label={l.toUpperCase()} lang={l} value={brand.siteName[l]} onChange={(v) => edit((c) => (c.brand.siteName[l] = v))} />
          ))}
        </div>
      </Card>

      <Card title={t('cfgColours')}>
        <div className="grid gap-3 sm:grid-cols-2">
          {COLOURS.map(([key, label]) => {
            const value = appearance[key]
            const complete = /^#[0-9A-Fa-f]{6}$/.test(value)
            // The primary colour is also used as text on white.
            const ratio = complete ? contrast(value, key === 'primary' ? '#FFFFFF' : onColor(value)) : 0
            return (
              <div key={key}>
                <label htmlFor={`colour-${key}`}>{t(label)}</label>
                <div className="mt-1 flex gap-2">
                  <input
                    type="color"
                    aria-label={t(label)}
                    className="h-11 w-14 shrink-0 rounded-lg border border-line"
                    value={complete ? value : '#000000'}
                    onChange={(e) => edit((c) => (c.appearance[key] = e.target.value.toUpperCase()))}
                  />
                  <input
                    id={`colour-${key}`}
                    className={`${field} !mt-0 font-mono`}
                    value={value}
                    maxLength={7}
                    onChange={(e) => edit((c) => (c.appearance[key] = e.target.value))}
                  />
                </div>
                {ratio < 4.5 && <p className="mt-1 text-negative">{t('cfgContrast')}</p>}
              </div>
            )
          })}
        </div>
        <button
          type="button"
          className={`${buttonSecondary} mt-3`}
          onClick={() =>
            edit((c) => {
              for (const [key] of COLOURS) c.appearance[key] = defaultConfig.appearance[key]
            })
          }
        >
          {t('cfgResetColours')}
        </button>
      </Card>

      <Card title={t('cfgLayout')}>
        <div className="flex flex-wrap gap-3">
          <Select
            label={t('cfgSidebar')}
            value={appearance.sidebar}
            options={[['brand', t('cfgSidebarBrand')], ['light', t('cfgSidebarLight')]]}
            onChange={(v) => edit((c) => (c.appearance.sidebar = v))}
          />
          <Select
            label={t('cfgDensity')}
            value={appearance.density}
            options={[['comfortable', t('cfgComfortable')], ['compact', t('cfgCompact')]]}
            onChange={(v) => edit((c) => (c.appearance.density = v))}
          />
          <Select
            label={t('cfgTextSize')}
            value={appearance.textScale}
            options={[['normal', t('cfgNormal')], ['large', t('cfgLarge')]]}
            onChange={(v) => edit((c) => (c.appearance.textScale = v))}
          />
        </div>
      </Card>

      <Card title={t('cfgWidgets')}>
        <Reorder items={dashboard.order} name={(id) => t(id)} onChange={(order) => edit((c) => (c.dashboard.order = order))}>
          {(id) => (
            <>
              <strong>{t(id)}</strong>
              <Check
                label={t('cfgVisible')}
                checked={!dashboard.hidden.includes(id)}
                onChange={(on) => edit((c) => (c.dashboard.hidden = on ? c.dashboard.hidden.filter((x) => x !== id) : [...c.dashboard.hidden, id]))}
              />
            </>
          )}
        </Reorder>
      </Card>
    </>
  )
}

import { ROLES } from '../../auth/model'
import { FEATURE_IDS, HIDEABLE_MODULES, type ModuleId } from '../../config/schema'
import { useI18n } from '../../i18n/i18n'
import { useDraft } from './draft'
import { Card, Check, Reorder, Text } from './ui'

type Hideable = (typeof HIDEABLE_MODULES)[number]
const hideable = (id: ModuleId): id is Hideable => (HIDEABLE_MODULES as readonly string[]).includes(id)
const optional = (id: ModuleId): id is (typeof FEATURE_IDS)[number] => (FEATURE_IDS as readonly string[]).includes(id)

export function Navigation() {
  const { draft, edit } = useDraft()
  const { language, t } = useI18n()
  const { order, labels, hiddenFor } = draft.navigation

  return (
    <Card title={t('cfgMenu')}>
      <p className="mb-3 text-muted">{t('cfgMenuNote')}</p>
      <Reorder items={order} name={(id) => labels[id][language]} onChange={(next) => edit((c) => (c.navigation.order = next))}>
        {(id) => (
          <>
            <div className="flex flex-wrap gap-3">
              {(['fr', 'en'] as const).map((l) => (
                <Text key={l} label={l.toUpperCase()} lang={l} value={labels[id][l]} onChange={(v) => edit((c) => (c.navigation.labels[id][l] = v))} />
              ))}
            </div>
            {optional(id) && (
              <Check label={t('cfgModuleOn')} checked={draft.features[id]} onChange={(on) => edit((c) => (c.features[id] = on))} />
            )}
            {hideable(id) && (
              <fieldset>
                <legend className="mt-2 text-muted">{t('cfgShownTo')}</legend>
                <div className="flex flex-wrap gap-x-5">
                  {ROLES.map((role) => (
                    <Check
                      key={role}
                      label={t(role)}
                      checked={!hiddenFor[id]?.includes(role)}
                      onChange={(shown) =>
                        edit((c) => {
                          const current = c.navigation.hiddenFor[id] ?? []
                          const next = shown ? current.filter((r) => r !== role) : [...current, role]
                          if (next.length) c.navigation.hiddenFor[id] = next
                          else delete c.navigation.hiddenFor[id]
                        })
                      }
                    />
                  ))}
                </div>
              </fieldset>
            )}
          </>
        )}
      </Reorder>
      <Check label={t('cfgPhotos')} checked={draft.features.inventoryPhotos} onChange={(on) => edit((c) => (c.features.inventoryPhotos = on))} />
    </Card>
  )
}

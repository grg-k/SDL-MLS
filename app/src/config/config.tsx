import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import defaults from './defaults.json'
import { siteConfigSchema, type ModuleId, type SiteConfig } from './schema'

export const defaultConfig: SiteConfig = siteConfigSchema.parse(defaults)

/** Invalid or missing stored config never breaks the app: fall back to the bundled defaults. */
export function resolveConfig(stored: unknown): SiteConfig {
  const parsed = siteConfigSchema.safeParse(stored)
  return parsed.success ? parsed.data : defaultConfig
}

export function isModuleEnabled(config: SiteConfig, id: ModuleId): boolean {
  return id === 'dashboard' || id === 'members' || id === 'group' || id === 'calendar' ? true : config.features[id]
}

interface Store {
  config: SiteConfig
  published: SiteConfig
  revisionId: string | null
  previewing: boolean
  setPublished: (config: SiteConfig, revisionId: string | null) => void
  /** Shows unpublished settings to the person editing them, and to nobody else. */
  setPreview: (config: SiteConfig | null) => void
}

const ConfigContext = createContext<Store>({
  config: defaultConfig,
  published: defaultConfig,
  revisionId: null,
  previewing: false,
  setPublished: () => {},
  setPreview: () => {},
})

export function ConfigProvider({ value = defaultConfig, children }: { value?: SiteConfig; children: ReactNode }) {
  const [live, setLive] = useState<{ config: SiteConfig; revisionId: string | null } | null>(null)
  const [preview, setPreview] = useState<SiteConfig | null>(null)
  const [actions] = useState(() => ({
    setPublished: (config: SiteConfig, revisionId: string | null) => setLive({ config, revisionId }),
    setPreview,
  }))
  const store = useMemo<Store>(() => {
    const published = live?.config ?? value
    return {
      ...actions,
      published,
      config: preview ?? published,
      revisionId: live?.revisionId ?? null,
      previewing: preview !== null,
    }
  }, [actions, live, preview, value])
  return <ConfigContext value={store}>{children}</ConfigContext>
}

export const useConfigStore = () => useContext(ConfigContext)
export const useConfig = () => useContext(ConfigContext).config

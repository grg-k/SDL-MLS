import type { SiteConfig } from '../config/schema'
import { onColor } from './color'

export function applyTheme({ appearance }: SiteConfig, root: HTMLElement = document.documentElement): void {
  for (const role of ['primary', 'positive', 'accent', 'negative'] as const) {
    root.style.setProperty(`--brand-${role}`, appearance[role])
    root.style.setProperty(`--brand-on-${role}`, onColor(appearance[role]))
  }
  root.dataset.density = appearance.density
  root.dataset.textScale = appearance.textScale
}

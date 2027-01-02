import { useEffect } from 'react'
import { useConfig } from '../config/config'
import { useI18n } from '../i18n/i18n'

/** The white panel most pages are made of. */
export const card = 'panel mb-4'

/** The browser tab says which screen is open. */
export function usePageTitle(title: string) {
  const { language } = useI18n()
  const site = useConfig().brand.siteName[language]
  useEffect(() => {
    document.title = `${title} · ${site}`
    return () => {
      document.title = site
    }
  }, [title, site])
}

export function PageTitle({ title }: { title: string }) {
  usePageTitle(title)
  return <h1 className="mb-3 text-2xl font-bold tracking-tight sm:mb-6 lg:text-3xl">{title}</h1>
}

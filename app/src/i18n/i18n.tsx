import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useConfig } from '../config/config'
import { en } from './en'
import { fr, type MessageKey } from './fr'

export type Language = 'fr' | 'en'
/** How dates and numbers are written: day before month in both languages. */
export const dateLocale = (language: Language) => (language === 'en' ? 'en-GB' : 'fr')
const messages = { fr, en }
const STORAGE_KEY = 'mls.language'

function storedLanguage(): Language {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'fr'
  } catch {
    return 'fr'
  }
}

interface I18n {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: MessageKey) => string
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(storedLanguage)

  const { text } = useConfig()

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // Private browsing: the choice simply lasts for this visit.
    }
  }, [language])

  // Wording changed in /admin wins over the bundled dictionary.
  const value = useMemo<I18n>(
    () => ({ language, setLanguage, t: (key) => text[language][key] ?? messages[language][key] }),
    [language, text],
  )
  return <I18nContext value={value}>{children}</I18nContext>
}

export function useI18n(): I18n {
  const value = useContext(I18nContext)
  if (!value) throw new Error('useI18n must be used inside I18nProvider')
  return value
}

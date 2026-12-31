import { useI18n } from '../i18n/i18n'

export function LanguageSwitch() {
  const { language, setLanguage, t } = useI18n()
  return (
    <div role="group" aria-label={t('language')} className="flex rounded-lg border border-line bg-white p-1">
      {(['fr', 'en'] as const).map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={language === code}
          onClick={() => setLanguage(code)}
          className={`min-h-11 min-w-11 rounded-md text-xs font-bold uppercase ${
            language === code ? 'bg-primary text-on-primary' : 'text-muted'
          }`}
        >
          {code}
        </button>
      ))}
    </div>
  )
}

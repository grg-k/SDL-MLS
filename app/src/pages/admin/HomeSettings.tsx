import { useEffect, useState } from 'react'
import { useAuth } from '../../auth/context'
import { CALENDAR_VIEWS, HOME_SECTIONS, type HomeSection } from '../../config/schema'
import { ImageError } from '../../data/assets'
import { loadOrg } from '../../data/org'
import { uploadPicture, usePicture } from '../../data/pictures'
import type { MessageKey } from '../../i18n/fr'
import { useI18n } from '../../i18n/i18n'
import type { Unit } from '../../members/model'
import { buttonSecondary, field } from '../AuthScreen'
import { useDraft } from './draft'
import { Card, Check, Reorder, Select, Text } from './ui'

const SECTION_KEYS: Record<HomeSection, MessageKey> = { announcements: 'annTitle', upcoming: 'homeNext', calendar: 'cfgCalendarSection', todo: 'homeTodo', figures: 'homeFigures' }
const VIEW_KEYS = { month: 'calMonth', week: 'calWeek', agenda: 'calAgenda' } as const

/** Stores a photograph for signed-in leaders and hands back its id. */
function Picture({ label, value, onChange }: { label: string; value: string; onChange: (id: string) => void }) {
  const { session } = useAuth()
  const { t } = useI18n()
  const src = usePicture(value || undefined)
  const [consent, setConsent] = useState(false)
  const [problem, setProblem] = useState<MessageKey | null>(null)
  const [busy, setBusy] = useState(false)
  if (session.status !== 'active') return null

  const upload = async (file: File | undefined) => {
    if (!file) return
    if (!consent) return setProblem('annConsentNeeded')
    setBusy(true)
    setProblem(null)
    try {
      onChange(await uploadPicture(session.identity.uid, file, consent))
    } catch (e) {
      setProblem(e instanceof ImageError ? 'annBadPicture' : 'genericError')
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset className="border-t border-line py-2">
      <legend className="font-semibold">{label}</legend>
      {src && <img src={src} alt="" className="my-2 h-24 rounded-lg object-cover" />}
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" className="size-5 shrink-0" checked={consent} onChange={(e) => { setConsent(e.target.checked); setProblem(null) }} />
        {t('annConsent')}
      </label>
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={label} className={`${field} py-2`} disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
      {value && (
        <button type="button" className={`${buttonSecondary} mt-2`} onClick={() => onChange('')}>
          {t('annRemovePicture')}
        </button>
      )}
      {problem && <p role="alert" className="text-negative">{t(problem)}</p>}
    </fieldset>
  )
}

export function HomeSettings() {
  const { session } = useAuth()
  const { draft, edit } = useDraft()
  const { language, t } = useI18n()
  const [units, setUnits] = useState<Unit[]>([])
  const home = draft.home

  useEffect(() => {
    if (session.status === 'active') void loadOrg(session).then((o) => setUnits(o.units.filter((u) => u.active)), () => {})
  }, [session])

  // Sections added later keep a place in the list.
  // The news always comes first, so it is not one of those to put in order.
  const order = [...home.sections, ...HOME_SECTIONS.filter((s) => !home.sections.includes(s))].filter((s) => s !== 'announcements')

  return (
    <>
      <Card title={t('cfgHomeSections')}>
        <Reorder items={order} name={(id) => t(SECTION_KEYS[id])} onChange={(next) => edit((c) => (c.home.sections = next))}>
          {(id) => (
            <>
              <strong>{t(SECTION_KEYS[id])}</strong>
              <Check
                label={t('cfgVisible')}
                checked={!home.hidden.includes(id)}
                onChange={(on) => edit((c) => (c.home.hidden = on ? c.home.hidden.filter((x) => x !== id) : [...c.home.hidden, id]))}
              />
            </>
          )}
        </Reorder>
        <div className="mt-3 flex flex-wrap gap-3">
          <Check
            label={`${t('annTitle')} : ${t('cfgVisible')}`}
            checked={!home.hidden.includes('announcements')}
            onChange={(on) => edit((c) => (c.home.hidden = on ? c.home.hidden.filter((x) => x !== 'announcements') : [...c.home.hidden, 'announcements']))}
          />
          <Select label={t('cfgHomeLayout')} value={home.layout} options={[['split', t('cfgSplit')], ['single', t('cfgSingle')]]} onChange={(v) => edit((c) => (c.home.layout = v))} />
          <Select
            label={t('cfgAnnShown')}
            value={String(home.announcements.shown)}
            options={[['1', '1'], ['2', '2'], ['3', '3']]}
            onChange={(v) => edit((c) => (c.home.announcements.shown = Number(v)))}
          />
        </div>
      </Card>

      <Card title={t('cfgHeaderPhoto')}>
        <p className="mb-2 text-muted">{t('cfgPictureNote')}</p>
        <Picture label={t('cfgHeaderPhoto')} value={home.headerPhoto} onChange={(id) => edit((c) => (c.home.headerPhoto = id))} />
        <h3 className="mt-3 font-bold">{t('cfgSeasons')}</h3>
        {home.seasons.map((s, i) => (
          <div key={i} className="border-t border-line py-2">
            <div className="flex flex-wrap items-end gap-3">
              <Text label={t('cfgSeasonFrom')} value={s.from} maxLength={5} onChange={(v) => edit((c) => (c.home.seasons[i]!.from = v))} />
              <Text label={t('cfgSeasonTo')} value={s.to} maxLength={5} onChange={(v) => edit((c) => (c.home.seasons[i]!.to = v))} />
              <button type="button" className={buttonSecondary} onClick={() => edit((c) => c.home.seasons.splice(i, 1))}>
                {t('actRemove')}
              </button>
            </div>
            <Picture label={`${s.from} – ${s.to}`} value={s.photo} onChange={(id) => edit((c) => (c.home.seasons[i]!.photo = id))} />
          </div>
        ))}
        {home.seasons.length < 6 && (
          <button type="button" className={`${buttonSecondary} mt-2`} onClick={() => edit((c) => c.home.seasons.push({ from: '12-01', to: '01-15', photo: '' }))}>
            {t('cfgSeasonAdd')}
          </button>
        )}
      </Card>

      {units.length > 0 && (
        <Card title={t('cfgUnitPhotos')}>
          {units.map((u) => (
            <Picture
              key={u.id}
              label={u.name}
              value={home.unitPhotos[u.id] ?? ''}
              onChange={(id) => edit((c) => (id ? (c.home.unitPhotos[u.id] = id) : delete c.home.unitPhotos[u.id]))}
            />
          ))}
        </Card>
      )}

      <Card title={t('cfgCategories')}>
        {Object.entries(home.categories).map(([id, c]) => (
          <div key={id} className="flex flex-wrap items-end gap-3 border-t border-line py-2">
            {(['fr', 'en'] as const).map((l) => (
              <Text key={l} label={l.toUpperCase()} lang={l} value={c.label[l]} onChange={(v) => edit((x) => (x.home.categories[id]!.label[l] = v))} />
            ))}
            <label>
              {t('cfgColour')}
              <input
                type="color"
                aria-label={`${t('cfgColour')} : ${c.label[language]}`}
                className="mt-1 block h-11 w-14 rounded-lg border border-line"
                value={c.color}
                onChange={(e) => edit((x) => (x.home.categories[id]!.color = e.target.value.toUpperCase()))}
              />
            </label>
          </div>
        ))}
        <button
          type="button"
          className={`${buttonSecondary} mt-2`}
          onClick={() => edit((x) => (x.home.categories[`extra-${Date.now().toString(36)}`] = { label: { fr: t('cfgNewCategory'), en: t('cfgNewCategory') }, color: '#475569' }))}
        >
          {t('cfgCategoryAdd')}
        </button>
        <div className="mt-3 flex flex-wrap gap-3">
          <Select
            label={t('cfgDefaultView')}
            value={home.calendarView}
            options={CALENDAR_VIEWS.map((v) => [v, t(VIEW_KEYS[v])])}
            onChange={(v) => edit((c) => (c.home.calendarView = v))}
          />
        </div>
        <Check label={t('cfgSubUnitEvents')} checked={home.subUnitEvents} onChange={(on) => edit((c) => (c.home.subUnitEvents = on))} />
      </Card>

      <Card title={t('cfgFieldMode')}>
        <Check label={t('cfgFieldOn')} checked={home.fieldMode.enabled} onChange={(on) => edit((c) => (c.home.fieldMode.enabled = on))} />
        <Check label={t('cfgFieldMenu')} checked={home.fieldMode.menu} onChange={(on) => edit((c) => (c.home.fieldMode.menu = on))} />
      </Card>
    </>
  )
}

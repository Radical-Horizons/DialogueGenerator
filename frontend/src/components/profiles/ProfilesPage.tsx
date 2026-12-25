/**
 * Écran « Profils d'auteur » (story 20.27, lot B) : `/profils?section=voix|templates`, dans la
 * coque des Réglages (en-tête 48 px, colonne 252 px, barre d'état 28 px ; README § 13 : pas de
 * board, écran non redessiné). Voix : liste et éditeur qui s'enregistre seul. Templates : le
 * catalogue en mode gestion. Sous 1024 px, les colonnes s'empilent. Invité : tout se lit,
 * rien ne s'écrit, la barre d'état le dit.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useAuthStore } from '../../store/authStore'
import { selectIsGuest } from '../../store/authSelectors'
import { useSceneProfileStore } from '../../store/sceneProfileStore'
import { useTemplateStore } from '../../store/templateStore'
import { redesignText } from '../../theme/redesignTokens'
import { AppPageSaveState, AppPageShell, AppPageTitle } from '../layout/AppPageShell'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { settingsHref, type SettingsSaveState } from '../../utils/settingsModel'
import { ProfilesSectionsColumn } from './ProfilesSectionsColumn'
import { TemplatesSection } from './TemplatesSection'
import { VoicesSection } from './VoicesSection'
import { PROFILES_SECTION_PARAM, profilesHref, resolveProfilesSection } from './profilesModel'

const SECTION_INTRO = {
  voix: "Une voix décrit la manière d'écrire d'une scène. La fiche de scène en choisit une ; son texte part avec chaque génération.",
  templates: 'Une configuration de scène réutilisable : distribution, lieu, brief et fiches liées.',
} as const

export function ProfilesPage() {
  const [searchParams] = useSearchParams()
  const section = resolveProfilesSection(searchParams.get(PROFILES_SECTION_PARAM))
  const { stacked, compact } = useAppPageSize()
  const navigate = useNavigate()
  const { canCreate, createNewScene } = useNewScene()
  const isGuest = useAuthStore(selectIsGuest)

  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        handler: openScenePaletteUnlessSelection,
        description: 'Ouvrir la palette de commandes',
      },
      {
        key: 'ctrl+,',
        handler: () => navigate(settingsHref()),
        description: 'Ouvrir les réglages',
        enabled: !isGuest,
      },
    ],
    [isGuest, navigate],
  )
  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = []
    if (canCreate) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    list.push({ id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) })
    if (!isGuest) list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    if (!isGuest) list.push({ id: 'nav.settings', label: 'Réglages', shortcut: 'ctrl+,', run: () => navigate(settingsHref()) })
    return list
  }, [canCreate, createNewScene, navigate, isGuest])

  const voices = useSceneProfileStore((s) => s.voices)
  const voicesStatus = useSceneProfileStore((s) => s.status)
  const [templatesRead, setTemplatesRead] = useState(false)
  useEffect(() => {
    void useSceneProfileStore.getState().load()
    void useTemplateStore
      .getState()
      .loadTemplates()
      .then(() => setTemplatesRead(true))
  }, [])
  const templateCount = useTemplateStore((s) => s.templates.length)
  const templatesLoaded = useTemplateStore((s) => templatesRead && !s.isLoading && s.error === null)
  const ownVoiceCount = voices.filter((v) => !v.prebuilt).length
  const subtitles = {
    // Un échec de lecture ne se dit pas « 0 VOIX ».
    voix: voicesStatus === 'ready' ? `${ownVoiceCount} VOIX` : undefined,
    templates: templatesLoaded ? `${templateCount} TEMPLATES` : undefined,
  }

  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  const onSaveStateChange = useCallback((state: SettingsSaveState) => setSaveState(state), [])
  // L'état d'enregistrement est celui de la section affichée.
  useEffect(() => {
    setSaveState({ status: 'idle' })
  }, [section.id])

  return (
    <AppPageShell
      testId="profiles-page"
      stacked={stacked}
      compact={compact}
      home={{ label: "PROFILS D'AUTEUR", to: profilesHref() }}
      sectionLabel={section.label}
      sectionTestId="profiles-breadcrumb-section"
      column={
        <ProfilesSectionsColumn currentId={section.id} subtitles={subtitles} stacked={stacked} showAccountLinks={!isGuest} />
      }
      status={
        isGuest ? (
          <span data-testid="profiles-guest-state">LECTURE SEULE · INVITÉ</span>
        ) : (
          <AppPageSaveState state={saveState} testId="profiles-save-state" />
        )
      }
      commands={paletteCommands}
      askScreen="profils"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 14 }}>
        <AppPageTitle compact={compact}>{section.label}</AppPageTitle>
        <span style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
          {SECTION_INTRO[section.id]}
          {!isGuest && ' Tout s’enregistre seul.'}
        </span>
      </div>
      {section.id === 'voix' && (
        <VoicesSection readOnly={isGuest} stacked={stacked} onSaveStateChange={onSaveStateChange} />
      )}
      {section.id === 'templates' && <TemplatesSection narrow={compact} />}
    </AppPageShell>
  )
}

/**
 * Écran « Réglages » (story 20.27, lot A ; board `Reglages`) : `/reglages?section=<id>`.
 * Remplace la modale Options : aucun bouton Enregistrer ni Appliquer, tout s'enregistre seul.
 * La section se lit dans l'URL (F5 et retour arrière). Sous 1024 px, les colonnes s'empilent.
 * Invité : Apparence (locale seulement, story 20.16) et Raccourcis ; le reste dit que les
 * réglages demandent un compte.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GDD_FICHES_QUERY_KEY, listGddFiches } from '../../api/gddFiches'
import { GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY, getGddFullSyncCheckpoint } from '../../api/gddNotionSync'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useAuthStore } from '../../store/authStore'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useLLMStore } from '../../store/llmStore'
import { redesignText } from '../../theme/redesignTokens'
import { AppPageSaveState, AppPageShell, AppPageTitle } from '../layout/AppPageShell'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { profilesHref } from '../profiles/profilesModel'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { BackupsSettings } from './BackupsSettings'
import { SettingsAccountSection } from './SettingsAccountSection'
import { SettingsAppearanceSection } from './SettingsAppearanceSection'
import { effectiveTheme, useAppearanceStore } from '../../store/appearanceStore'
import { appearanceSummary } from '../../utils/appearance'
import { settingsHairline, settingsOutlineButton } from './settingsStyles'
import { SettingsModelsSection } from './SettingsModelsSection'
import { SettingsNotionSection } from './SettingsNotionSection'
import { SettingsSectionsColumn } from './SettingsSectionsColumn'
import { SettingsShortcutsSection } from './SettingsShortcutsSection'
import {
  GUEST_OPEN_SETTINGS_SECTIONS,
  SETTINGS_SECTION_PARAM,
  resolveSettingsSection,
  settingsHref,
  settingsSectionHint,
  type SettingsSaveState,
} from '../../utils/settingsModel'

export const SETTINGS_GUEST_TEXT = 'Les réglages demandent un compte'

export function SettingsPage() {
  const [searchParams] = useSearchParams()
  const section = resolveSettingsSection(searchParams.get(SETTINGS_SECTION_PARAM))
  const { stacked, compact } = useAppPageSize()
  const navigate = useNavigate()
  const { canCreate, createNewScene } = useNewScene()
  const isGuest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))

  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        handler: openScenePaletteUnlessSelection,
        description: 'Ouvrir la palette de commandes',
      },
    ],
    [],
  )
  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = []
    if (canCreate) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    list.push({ id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) })
    list.push({ id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) })
    if (!isGuest) list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    return list
  }, [canCreate, createNewScene, navigate, isGuest])

  // Les champs de contexte et la prévisualisation lisent la configuration par défaut.
  const loadDefaultConfig = useContextConfigStore((s) => s.loadDefaultConfig)
  useEffect(() => {
    if (!isGuest) loadDefaultConfig().catch(console.error)
  }, [isGuest, loadDefaultConfig])

  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const loadModels = useLLMStore((s) => s.loadModels)
  useEffect(() => {
    if (!isGuest && availableModels.length === 0) void loadModels()
  }, [isGuest, availableModels.length, loadModels])
  const modelLabel = (availableModels.find((m) => m.api_identifier === model)?.display_name ?? model).toUpperCase()

  const fichesQuery = useQuery({ queryKey: GDD_FICHES_QUERY_KEY, queryFn: listGddFiches, enabled: !isGuest })
  const checkpointQuery = useQuery({
    queryKey: GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY,
    queryFn: getGddFullSyncCheckpoint,
    enabled: !isGuest,
    staleTime: 10_000,
  })
  const notionResumeAvailable = checkpointQuery.data?.resumable === true
  const fichesTotal = fichesQuery.data?.total

  const appearance = useAppearanceStore((s) => s.appearance)
  const systemDark = useAppearanceStore((s) => s.systemDark)
  const apparence = appearanceSummary(appearance, effectiveTheme({ appearance, systemDark }))
  const subtitles = isGuest
    ? { apparence }
    : {
        apparence,
        modeles: modelLabel,
        notion: notionResumeAvailable ? 'REPRISE' : fichesTotal !== undefined ? `${fichesTotal} FICHES` : undefined,
      }

  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  const onSaveStateChange = useCallback((state: SettingsSaveState) => setSaveState(state), [])

  const hint = settingsSectionHint(section.id)
  const locked = isGuest && !GUEST_OPEN_SETTINGS_SECTIONS.has(section.id)

  return (
    <AppPageShell
      testId="settings-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'RÉGLAGES', to: settingsHref() }}
      sectionLabel={section.label}
      sectionTestId="settings-breadcrumb-section"
      column={<SettingsSectionsColumn currentId={section.id} subtitles={subtitles} stacked={stacked} isGuest={isGuest} />}
      status={
        isGuest ? (
          <span>{section.id === 'apparence' ? 'INVITÉ · APPARENCE GARDÉE SUR CE POSTE' : 'LECTURE SEULE · INVITÉ'}</span>
        ) : (
          <>
            <AppPageSaveState state={saveState} testId="settings-save-state" />
            <span>MODÈLE {modelLabel}</span>
          </>
        )
      }
      commands={paletteCommands}
      askScreen="reglages"
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '9px 20px', flexWrap: 'wrap', marginBottom: 14 }}>
        <AppPageTitle compact={compact}>{section.label}</AppPageTitle>
        {!locked && hint && <span style={{ fontSize: '13px', color: redesignText.secondary }}>{hint}</span>}
      </div>
      {locked ? (
        <div data-testid="settings-guest" style={{ borderTop: settingsHairline, padding: '20px 0', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
          <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.5, color: redesignText.body }}>
            {SETTINGS_GUEST_TEXT}. Apparence et Raccourcis : ouverts sans compte.
          </p>
          <button type="button" onClick={() => navigate('/login')} style={settingsOutlineButton}>
            Connexion
          </button>
        </div>
      ) : (
        <>
          {section.id === 'apparence' && (
            <SettingsAppearanceSection compact={stacked} onSaveStateChange={onSaveStateChange} />
          )}
          {section.id === 'modeles' && <SettingsModelsSection onSaveStateChange={onSaveStateChange} />}
          {section.id === 'notion' && <SettingsNotionSection notionResumeAvailable={notionResumeAvailable} />}
          {section.id === 'sauvegardes' && <BackupsSettings stacked={stacked} />}
          {section.id === 'raccourcis' && <SettingsShortcutsSection />}
          {section.id === 'compte' && <SettingsAccountSection />}
        </>
      )}
    </AppPageShell>
  )
}

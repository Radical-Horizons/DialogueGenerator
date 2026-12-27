/**
 * Écran « Réglages » (story 20.27, lot A ; board `Reglages`) : `/reglages?section=<id>`.
 * Remplace la modale Options : aucun bouton Enregistrer ni Appliquer, tout s'enregistre seul.
 * La section se lit dans l'URL (F5 et retour arrière). Sous 1024 px, les colonnes s'empilent.
 */
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GDD_FICHES_QUERY_KEY, listGddFiches } from '../../api/gddFiches'
import { GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY, getGddFullSyncCheckpoint } from '../../api/gddNotionSync'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useAuthStore } from '../../store/authStore'
import { selectIsActiveAdmin } from '../../store/authSelectors'
import { useLLMStore } from '../../store/llmStore'
import { redesignText } from '../../theme/redesignTokens'
import { AppPageSaveState, AppPageShell, AppPageTitle } from '../layout/AppPageShell'
import { usePageCommands } from '../layout/usePageCommands'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { BackupsSettings } from './BackupsSettings'
import { SettingsAccountSection } from './SettingsAccountSection'
import { SettingsAppearanceSection } from './SettingsAppearanceSection'
import { effectiveTheme, useAppearanceStore } from '../../store/appearanceStore'
import { appearanceSummary } from '../../utils/appearance'
import { SettingsModelsSection } from './SettingsModelsSection'
import { SettingsNotionSection } from './SettingsNotionSection'
import { SettingsSectionsColumn } from './SettingsSectionsColumn'
import { SettingsShortcutsSection } from './SettingsShortcutsSection'
import {
  SETTINGS_SECTION_PARAM,
  resolveSettingsSection,
  settingsHref,
  settingsSectionHint,
  type SettingsSaveState,
} from '../../utils/settingsModel'

export function SettingsPage() {
  const [searchParams] = useSearchParams()
  const section = resolveSettingsSection(searchParams.get(SETTINGS_SECTION_PARAM))
  const { stacked, compact } = useAppPageSize()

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
  const paletteCommands = usePageCommands()

  // Les champs de contexte et la prévisualisation lisent la configuration par défaut.
  const loadDefaultConfig = useContextConfigStore((s) => s.loadDefaultConfig)
  useEffect(() => {
    loadDefaultConfig().catch(console.error)
  }, [loadDefaultConfig])

  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const loadModels = useLLMStore((s) => s.loadModels)
  useEffect(() => {
    if (availableModels.length === 0) void loadModels()
  }, [availableModels.length, loadModels])
  const modelLabel = (availableModels.find((m) => m.api_identifier === model)?.display_name ?? model).toUpperCase()

  const fichesQuery = useQuery({ queryKey: GDD_FICHES_QUERY_KEY, queryFn: listGddFiches })
  // Une synchronisation interrompue ne se reprend que par l'administrateur.
  const canSync = useAuthStore(selectIsActiveAdmin)
  const checkpointQuery = useQuery({
    enabled: canSync,
    queryKey: GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY,
    queryFn: getGddFullSyncCheckpoint,
    staleTime: 10_000,
  })
  const notionResumeAvailable = canSync && checkpointQuery.data?.resumable === true
  const fichesTotal = fichesQuery.data?.total

  const appearance = useAppearanceStore((s) => s.appearance)
  const systemDark = useAppearanceStore((s) => s.systemDark)
  const apparence = appearanceSummary(appearance, effectiveTheme({ appearance, systemDark }))
  const subtitles = {
    apparence,
    modeles: modelLabel,
    notion: notionResumeAvailable ? 'REPRISE' : fichesTotal !== undefined ? `${fichesTotal} FICHES` : undefined,
  }

  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  const onSaveStateChange = useCallback((state: SettingsSaveState) => setSaveState(state), [])

  const hint = settingsSectionHint(section.id)

  return (
    <AppPageShell
      testId="settings-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'RÉGLAGES', to: settingsHref() }}
      sectionLabel={section.label}
      sectionTestId="settings-breadcrumb-section"
      column={<SettingsSectionsColumn currentId={section.id} subtitles={subtitles} stacked={stacked} />}
      status={
        <>
          <AppPageSaveState state={saveState} testId="settings-save-state" />
          <span>MODÈLE {modelLabel}</span>
        </>
      }
      commands={paletteCommands}
      askScreen="reglages"
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '9px 20px', flexWrap: 'wrap', marginBottom: 14 }}>
        <AppPageTitle compact={compact}>{section.label}</AppPageTitle>
        {hint && <span style={{ fontSize: '13px', color: redesignText.secondary }}>{hint}</span>}
      </div>
      {section.id === 'apparence' && (
        <SettingsAppearanceSection compact={stacked} onSaveStateChange={onSaveStateChange} />
      )}
      {section.id === 'modeles' && <SettingsModelsSection onSaveStateChange={onSaveStateChange} />}
      {section.id === 'notion' && <SettingsNotionSection notionResumeAvailable={notionResumeAvailable} />}
      {section.id === 'sauvegardes' && <BackupsSettings stacked={stacked} />}
      {section.id === 'raccourcis' && <SettingsShortcutsSection />}
      {section.id === 'compte' && <SettingsAccountSection />}
    </AppPageShell>
  )
}

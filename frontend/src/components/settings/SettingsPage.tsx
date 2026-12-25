/**
 * Écran « Réglages » (story 20.27, lot A ; board `Reglages`) : `/reglages?section=<id>`.
 * Remplace la modale Options : aucun bouton Enregistrer ni Appliquer, tout s'enregistre seul.
 * La section se lit dans l'URL (F5 et retour arrière). Sous 1024 px, les colonnes s'empilent.
 * Invité : Apparence (locale seulement, story 20.16) et Raccourcis ; le reste dit que les
 * réglages demandent un compte.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GDD_FICHES_QUERY_KEY, listGddFiches } from '../../api/gddFiches'
import { GDD_FULL_SYNC_CHECKPOINT_QUERY_KEY, getGddFullSyncCheckpoint } from '../../api/gddNotionSync'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useAuthStore } from '../../store/authStore'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useLLMStore } from '../../store/llmStore'
import { redesignAccent, redesignFont, redesignState, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { AccountMenu } from '../layout/AccountMenu'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { profilesHref } from '../profiles/profilesModel'
import { SceneSearchButton } from '../scene/shell/SceneHeader'
import { ScenePalette } from '../scene/palette/ScenePalette'
import { AskDrawerHost } from '../scene/discussion/AskDrawerHost'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { BackupsSettings } from './BackupsSettings'
import { SettingsAccountSection } from './SettingsAccountSection'
import { SettingsAppearanceSection } from './SettingsAppearanceSection'
import { effectiveTheme, useAppearanceStore } from '../../store/appearanceStore'
import { appearanceSummary } from '../../utils/appearance'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from './settingsStyles'
import { SettingsModelsSection } from './SettingsModelsSection'
import { SettingsNotionSection } from './SettingsNotionSection'
import { SettingsSectionsColumn } from './SettingsSectionsColumn'
import { SettingsShortcutsSection } from './SettingsShortcutsSection'
import {
  GUEST_OPEN_SETTINGS_SECTIONS,
  SETTINGS_SECTION_PARAM,
  resolveSettingsSection,
  settingsHref,
  settingsSaveLabel,
  settingsSectionHint,
  type SettingsSaveState,
} from './settingsModel'

export const SETTINGS_WIDE_QUERY = '(min-width: 1024px)'
export const SETTINGS_COMPACT_QUERY = '(max-width: 767px)'
export const SETTINGS_GUEST_TEXT = 'Les réglages demandent un compte'

export function SettingsPage() {
  const envelopeRef = useRef<HTMLDivElement>(null)
  const [searchParams] = useSearchParams()
  const section = resolveSettingsSection(searchParams.get(SETTINGS_SECTION_PARAM))
  const stacked = !useMediaQuery(SETTINGS_WIDE_QUERY)
  const compact = useMediaQuery(SETTINGS_COMPACT_QUERY)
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
    <div
      data-testid="settings-page"
      style={{
        height: stacked ? 'auto' : '100vh',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: stacked ? 'visible' : 'hidden',
        overflowX: 'hidden',
        background: redesignSurface.base,
        color: redesignText.body,
        fontFamily: redesignFont.sans,
      }}
    >
      {/* Tout sauf le tiroir Demander : `inert` tant qu'il est ouvert (`useModalDrawer`). */}
      <div ref={envelopeRef} style={{ display: 'contents' }}>
      <header
        style={{
          height: 48,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'grid',
          gridTemplateColumns: compact ? 'minmax(0, 1fr) auto auto' : 'minmax(0, 1fr) minmax(0, 380px) minmax(0, 1fr)',
          alignItems: 'center',
          gap: compact ? 9 : 20,
          padding: stacked ? '0 14px' : '0 20px',
          borderBottom: settingsHairline,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, minWidth: 0, overflow: 'hidden' }}>
          {!stacked && (
            <Link
              to={SCENE_PATH}
              style={{
                fontFamily: redesignFont.serif,
                fontSize: '19px',
                lineHeight: 1,
                color: redesignText.strong,
                whiteSpace: 'nowrap',
                textDecoration: 'none',
              }}
            >
              Dialogue<span style={{ fontStyle: 'italic', color: redesignAccent.base }}>Generator</span>
            </Link>
          )}
          <nav aria-label="Fil d'Ariane" style={{ display: 'flex', alignItems: 'baseline', gap: 9, minWidth: 0 }}>
            <Link to={settingsHref()} style={{ ...settingsMonoLabel, letterSpacing: '0.1em', whiteSpace: 'nowrap', textDecoration: 'none' }}>
              RÉGLAGES
            </Link>
            <span aria-hidden="true" style={{ color: redesignText.label }}>
              /
            </span>
            <span
              aria-current="page"
              data-testid="settings-breadcrumb-section"
              style={{ fontSize: '13px', color: redesignText.strong, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {section.label}
            </span>
          </nav>
        </div>
        <SceneSearchButton compact={compact} />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <AccountMenu variant="scene" />
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: stacked ? 'column' : 'row' }}>
        <SettingsSectionsColumn currentId={section.id} subtitles={subtitles} stacked={stacked} isGuest={isGuest} />
        <main
          aria-label={section.label}
          style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: stacked ? 'visible' : 'auto', padding: stacked ? '20px 16px 0' : '26px 40px 0' }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '9px 20px', flexWrap: 'wrap', marginBottom: 14 }}>
            <h1
              style={{
                margin: 0,
                fontFamily: redesignFont.serif,
                fontWeight: 400,
                fontSize: compact ? '28px' : '34px',
                lineHeight: 1,
                color: redesignText.strong,
              }}
            >
              {section.label}
            </h1>
            {!locked && hint && <span style={{ fontSize: '13px', color: redesignText.secondary }}>{hint}</span>}
          </div>
          {locked ? (
            <div data-testid="settings-guest" style={{ borderTop: settingsHairline, padding: '20px 0', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
              <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.5, color: redesignText.body }}>
                {SETTINGS_GUEST_TEXT}. Les raccourcis restent lisibles sans compte.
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
        </main>
      </div>

      <footer
        aria-label="État"
        style={{
          minHeight: 28,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '5px 20px',
          padding: '0 20px',
          borderTop: settingsHairline,
          fontFamily: redesignFont.mono,
          fontSize: '10.5px',
          letterSpacing: '0.05em',
          color: redesignText.muted,
        }}
      >
        {isGuest ? (
          <span>{section.id === 'apparence' ? 'INVITÉ · APPARENCE GARDÉE SUR CE POSTE' : 'LECTURE SEULE · INVITÉ'}</span>
        ) : (
          <span role="status" data-testid="settings-save-state" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span
              aria-hidden="true"
              style={{
                width: 6,
                height: 6,
                borderRadius: 99,
                background:
                  saveState.status === 'error'
                    ? redesignState.error
                    : saveState.status === 'saving'
                      ? redesignAccent.base
                      : redesignState.ok,
              }}
            />
            {settingsSaveLabel(saveState)}
          </span>
        )}
        {!isGuest && <span>MODÈLE {modelLabel}</span>}
        <span style={{ flex: 1 }} />
        <Link
          to={settingsHref('raccourcis')}
          style={{ color: redesignText.muted, textDecoration: 'none', minHeight: 24, display: 'flex', alignItems: 'center' }}
        >
          ? RACCOURCIS
        </Link>
      </footer>
      </div>
      <ScenePalette openSceneId={null} commands={paletteCommands} askScreen="reglages" />
      <AskDrawerHost inertRootRef={envelopeRef} />
    </div>
  )
}

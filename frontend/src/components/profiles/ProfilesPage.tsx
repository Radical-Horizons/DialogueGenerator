/**
 * Écran « Profils d'auteur » (story 20.27, lot B) : `/profils?section=voix|templates`, dans la
 * coque des Réglages (en-tête 48 px, colonne 252 px, barre d'état 28 px ; README § 13 : pas de
 * board, écran non redessiné). Voix : liste et éditeur qui s'enregistre seul. Templates : le
 * catalogue en mode gestion. Sous 1024 px, les colonnes s'empilent. Invité : tout se lit,
 * rien ne s'écrit, la barre d'état le dit.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useAuthStore } from '../../store/authStore'
import { selectIsGuest } from '../../store/authSelectors'
import { useSceneProfileStore } from '../../store/sceneProfileStore'
import { useTemplateStore } from '../../store/templateStore'
import { redesignAccent, redesignFont, redesignState, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { AccountMenu } from '../layout/AccountMenu'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { SceneSearchButton } from '../scene/shell/SceneHeader'
import { ScenePalette } from '../scene/palette/ScenePalette'
import { AskDrawerHost } from '../scene/discussion/AskDrawerHost'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { settingsHref, settingsSaveLabel, type SettingsSaveState } from '../settings/settingsModel'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { ProfilesSectionsColumn } from './ProfilesSectionsColumn'
import { TemplatesSection } from './TemplatesSection'
import { VoicesSection } from './VoicesSection'
import { PROFILES_SECTION_PARAM, profilesHref, resolveProfilesSection } from './profilesModel'

export const PROFILES_WIDE_QUERY = '(min-width: 1024px)'
export const PROFILES_COMPACT_QUERY = '(max-width: 767px)'

const SECTION_INTRO = {
  voix: "Une voix décrit la manière d'écrire d'une scène. La fiche de scène en choisit une ; son texte part avec chaque génération.",
  templates: 'Une configuration de scène réutilisable : distribution, lieu, brief et fiches liées.',
} as const

export function ProfilesPage() {
  const envelopeRef = useRef<HTMLDivElement>(null)
  const [searchParams] = useSearchParams()
  const section = resolveProfilesSection(searchParams.get(PROFILES_SECTION_PARAM))
  const stacked = !useMediaQuery(PROFILES_WIDE_QUERY)
  const compact = useMediaQuery(PROFILES_COMPACT_QUERY)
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
    <div
      data-testid="profiles-page"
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
            <Link to={profilesHref()} style={{ ...settingsMonoLabel, letterSpacing: '0.1em', whiteSpace: 'nowrap', textDecoration: 'none' }}>
              PROFILS D'AUTEUR
            </Link>
            <span aria-hidden="true" style={{ color: redesignText.label }}>
              /
            </span>
            <span
              aria-current="page"
              data-testid="profiles-breadcrumb-section"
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
        <ProfilesSectionsColumn currentId={section.id} subtitles={subtitles} stacked={stacked} showAccountLinks={!isGuest} />
        <main
          aria-label={section.label}
          style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: stacked ? 'visible' : 'auto', padding: stacked ? '20px 16px 0' : '26px 40px 0' }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 14 }}>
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
            <span style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
              {SECTION_INTRO[section.id]}
              {!isGuest && ' Tout s’enregistre seul.'}
            </span>
          </div>
          {section.id === 'voix' && (
            <VoicesSection readOnly={isGuest} stacked={stacked} onSaveStateChange={onSaveStateChange} />
          )}
          {section.id === 'templates' && <TemplatesSection narrow={compact} />}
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
          <span data-testid="profiles-guest-state">LECTURE SEULE · INVITÉ</span>
        ) : (
          <span role="status" data-testid="profiles-save-state" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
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
        <span style={{ flex: 1 }} />
        <Link
          to={settingsHref('raccourcis')}
          style={{ color: redesignText.muted, textDecoration: 'none', minHeight: 24, display: 'flex', alignItems: 'center' }}
        >
          ? RACCOURCIS
        </Link>
      </footer>
      </div>
      <ScenePalette openSceneId={null} commands={paletteCommands} askScreen="profils" />
      <AskDrawerHost inertRootRef={envelopeRef} />
    </div>
  )
}

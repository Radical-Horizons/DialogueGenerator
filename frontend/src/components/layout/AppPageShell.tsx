/**
 * Coque des écrans hors scène (Réglages, Profils d'auteur, Usage, Administration, Aide, connexion ; boards
 * `Reglages`, `Aide`) : en-tête de 48 px avec fil d'Ariane, recherche et compte, colonne, contenu, barre
 * d'état de 28 px, palette, raccourcis et tiroir Demander. L'écran fournit sa colonne, son contenu et ce
 * que dit la barre d'état.
 */
import { useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { UiHelpScreen } from '../../api/aiConversations'
import { useSaveStateAnnouncement } from '../../hooks/useSaveStateAnnouncement'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { redesignAccent, redesignFont, redesignState, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { shellSafeAreaCssVars } from '../../theme/responsiveChrome'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { settingsHref, settingsSaveLabel, type SettingsSaveState } from '../../utils/settingsModel'
import { AskDrawerHost } from '../scene/discussion/AskDrawerHost'
import { ScenePalette } from '../scene/palette/ScenePalette'
import { SceneSearchButton } from '../scene/shell/SceneHeader'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { AccountMenu } from './AccountMenu'
import { usePageCommands, usePageShortcuts } from './usePageCommands'

export interface AppPageShellProps {
  testId: string
  /** Sous 1024 px : colonnes empilées, la page défile. */
  stacked: boolean
  /** Sous 768 px : en-tête resserré. */
  compact: boolean
  /** Premier maillon du fil d'Ariane. */
  home: { label: string; to: string; state?: unknown }
  sectionLabel: string
  sectionTestId: string
  /** Colonne gauche ; absente à la connexion. */
  column?: ReactNode
  /** Gauche de la barre d'état. */
  status: ReactNode
  /** Écran annoncé par « Demander comment faire » ; absent, la palette ne le propose pas. */
  askScreen?: UiHelpScreen
  /** L'écran pose lui-même ses marges et ses zones qui défilent. */
  bare?: boolean
  /** L'écran a son propre champ de recherche : au téléphone, la loupe de l'en-tête s'efface. */
  ownSearch?: boolean
  children: ReactNode
}

export function AppPageShell({
  testId,
  stacked,
  compact,
  home,
  sectionLabel,
  sectionTestId,
  column,
  status,
  askScreen,
  bare = false,
  ownSearch = false,
  children,
}: AppPageShellProps) {
  const envelopeRef = useRef<HTMLDivElement>(null)
  const isGuest = useAuthStore(selectIsGuest)
  // Sans session (serveur injoignable à la connexion), il n'y a rien à chercher.
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const commands = usePageCommands()
  usePageShortcuts()
  return (
    <div
      data-testid={testId}
      style={{
        height: stacked ? 'auto' : '100vh',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: stacked ? 'visible' : 'hidden',
        overflowX: 'hidden',
        boxSizing: 'border-box',
        paddingTop: `var(${shellSafeAreaCssVars.top})`,
        paddingRight: `var(${shellSafeAreaCssVars.right})`,
        paddingBottom: `var(${shellSafeAreaCssVars.bottom})`,
        paddingLeft: `var(${shellSafeAreaCssVars.left})`,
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
            gridTemplateColumns: compact ? 'minmax(0, 1fr) auto auto' : 'minmax(0, 1fr) minmax(0, clamp(240px, 27vw, 380px)) minmax(0, 1fr)',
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
              <Link to={home.to} state={home.state} style={{
                  ...settingsMonoLabel,
                  letterSpacing: '0.1em',
                  minWidth: 0,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  textDecoration: 'none',
                }}>
                {home.label}
              </Link>
              <span aria-hidden="true" style={{ color: redesignText.label }}>
                /
              </span>
              <span
                aria-current="page"
                data-testid={sectionTestId}
                style={{
                  // À l'étroit, c'est l'étape d'avant qui se coupe d'abord ; il lui reste au moins 26 px.
                  flexShrink: 0,
                  maxWidth: 'calc(100% - 50px)',
                  fontSize: '13px',
                  color: redesignText.strong,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {sectionLabel}
              </span>
            </nav>
          </div>
          {!isAuthenticated || (compact && ownSearch) ? <span /> : <SceneSearchButton compact={compact} />}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <AccountMenu />
          </div>
        </header>

        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: stacked ? 'column' : 'row' }}>
          {column}
          <main
            aria-label={sectionLabel}
            style={
              bare
                ? { flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }
                : { flex: 1, minWidth: 0, minHeight: 0, overflowY: stacked ? 'visible' : 'auto', padding: stacked ? '20px 16px 0' : '26px 40px 0' }
            }
          >
            {children}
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
          {status}
          <span style={{ flex: 1 }} />
          {!isGuest && (
            <Link
              to={settingsHref('raccourcis')}
              style={{ color: redesignText.muted, textDecoration: 'none', minHeight: 24, display: 'flex', alignItems: 'center' }}
            >
              ? RACCOURCIS
            </Link>
          )}
        </footer>
      </div>
      <ScenePalette openSceneId={null} commands={commands} askScreen={askScreen} />
      <AskDrawerHost inertRootRef={envelopeRef} />
    </div>
  )
}

export function AppPageTitle({ compact, children }: { compact: boolean; children: ReactNode }) {
  return (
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
      {children}
    </h1>
  )
}

/** « ENREGISTRÉ · 11:24 » et son point, dans la barre d'état. */
export function AppPageSaveState({ state, testId }: { state: SettingsSaveState; testId: string }) {
  useSaveStateAnnouncement(state)
  return (
    <span data-testid={testId} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: 99,
          background:
            state.status === 'error' ? redesignState.error : state.status === 'saving' ? redesignAccent.base : redesignState.ok,
        }}
      />
      {settingsSaveLabel(state)}
    </span>
  )
}

/**
 * Barre d'état d'une scène, 28 px, 44 sous 1024 px et au doigt (boards `Main`, `Problemes`, `Etats`), story 20.5 :
 * ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS.
 * Invité : LECTURE SEULE ··· MOTS · LECTURE, rien d'autre. Compte sans droit d'écriture, scène d'exemple
 * comprise : LECTURE SEULE · PROBLÈMES · CONTEXTE, sans enregistrement, tokens, modèle, lot ni aide de gestes.
 * Écrivain : CONTEXTE ouvre le tiroir de génération (story 20.25) ; un seul tiroir ou popover de la
 * barre à la fois.
 * Sous 768 px (`compact`, lot D) : ENREGISTRÉ · PROBLÈMES · MODÈLE ··· ? ; vue Graphe : ENREGISTRÉ ·
 * LOT · « GRAPHE · LECTURE AU TÉLÉPHONE » ··· ?.
 * Barre pleine : les commandes restent toutes dans la fenêtre. TOKENS / RÉPLIQUE demande 1280 px ;
 * l'aide de gestes, l'ambiance et les mots se montrent entiers ou pas du tout (`WholeItems`).
 * Vue Graphe (story 20.7, lot B ; board `Graphe`) : l'aide de gestes avant MOTS · LECTURE.
 * Vue Jouer (story 20.24, lot A ; board `Jouer`) : « PARTIE · n CHOIX » avant MOTS, invité compris.
 * Au téléphone (lot C, board `Mobile`) : « PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE ··· n CHOIX » seuls.
 * Lot (story 20.12 lot B, board `Lot`) : après MODÈLE, « n SUITES À ÉCRIRE · CTRL+MAJ+↵ » ou
 * l'avancement du lot (`SceneLotStatus`) ; un seul tiroir ou popover à la fois.
 * Accueil, sans scène (story 20.26 lot B, board `Bibliotheque`) : « TOUTES LES SCÈNES AFFICHÉES »
 * ou « n SUR N AFFICHÉES » à droite.
 * Mode Focus (story 20.16, board `Main`) : ENREGISTRÉ · FOCUS · ÉCHAP POUR SORTIR ··· MOTS · ? RACCOURCIS.
 * Recherche dans le GDD à refaire (story 15.6, board `Contexte`) : « ▲ À REFAIRE » dans CONTEXTE.
 * Ambiance (story 20.20, board `Ambiance`) : « AMBIANCE PLEINE · BRAISE » avant l'espace (après
 * l'aide de gestes, qui passe d'abord), la teinte
 * seulement dans une scène teintée ; ni au téléphone, ni en mode Focus, ni en Ambiance Aucune.
 */
import { useCallback, useEffect, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { selectIsGuest } from '../../../store/authSelectors'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneSearchStore } from '../../../store/sceneSearchStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { usePlayGame } from '../../../store/playStore'
import { countPlayedChoices, playCountLabel } from '../../../utils/playthroughReplay'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { staleSearchTitle } from '../../../utils/sceneSearchFreshness'
import { countSceneWords, formatSceneReading } from '../../../utils/sceneWordCount'
import { derivedSelector } from '../../../utils/reuseUnchanged'
import { SCENE_WIDE_QUERY, useSceneNarrowerThan, useSceneTouchTargets } from '../../../hooks/useSceneBinderLayout'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useSceneReplyEstimate } from '../../../hooks/useSceneReplyEstimate'
import { useSearchStaleReasons } from '../../../hooks/useSceneFicheStatus'
import { selectContentNodes } from '../../../hooks/useSceneSheet'
import { GraphSaveStatusIndicator } from '../../graph/GraphSaveStatusIndicator'
import { SceneHealthPopover } from './SceneHealthPopover'
import { SceneModelPopover } from './SceneModelPopover'
import { SceneShortcutsPopover } from './SceneShortcutsPopover'
import { formatContextFiches, formatTokensPerReply, statusColors, statusSegmentStyle } from './statusBarStyles'
import { CONTEXT_DRAWER_ID } from './contextDrawerStyles'
import { SCENE_TOUCH_TARGET_PX } from './binderStyles'
import type { SceneView } from '../../../utils/sceneRoute'
import { SceneLotStatus } from '../lot/SceneLotStatus'
import { useDrawerStore } from '../../../store/drawerStore'
import { useSceneStatusPopoverStore, type SceneStatusPopover } from '../../../store/sceneStatusPopoverStore'
import { useSceneAmbiance } from '../../../hooks/useSceneAmbiance'
import { ambianceStatusLabel } from '../../../utils/sceneAmbiance'

/** Aide de gestes du board `Graphe`, un geste par morceau. */
const GRAPH_GESTURES = ['CLIC DANS LE TEXTE : ÉCRIRE', ' · EN-TÊTE : DÉPLACER', ' · L : TECHNIQUE'] as const

/**
 * Une ligne dont chaque élément se montre entier ou pas du tout : celui qui n'y tient pas passe à la
 * ligne suivante, hors du cadre. L'élément vide de tête y fait passer aussi le premier.
 */
function WholeItems({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <span style={{ height: '1lh', minWidth: 0, overflow: 'hidden', display: 'flex', flexWrap: 'wrap', ...style }}>
      <span aria-hidden="true" style={{ height: '100%' }} />
      {children}
    </span>
  )
}

export interface SceneStatusBarProps {
  hasScene: boolean
  compact?: boolean
  /** Le tiroir Contexte peut s'ouvrir ; sinon CONTEXTE reste un texte. */
  contextDrawerAllowed?: boolean
  contextButtonRef?: RefObject<HTMLButtonElement>
  /** Vue affichée : la vue Graphe ajoute l'aide de gestes, la vue Jouer le compte de la partie. */
  view?: SceneView
  /** Accueil : compte des scènes affichées, montré seulement sans scène. */
  homeShown?: string | null
  /** Le tiroir Lot peut s'ouvrir (écrivain, ni téléphone ni lecture seule). */
  lotDrawerAllowed?: boolean
  lotButtonRef?: RefObject<HTMLButtonElement>
  /** Mode Focus : barre réduite. */
  focusActive?: boolean
}

export const FOCUS_STATUS_LABEL = 'FOCUS · ÉCHAP POUR SORTIR'
/** Vue Graphe au téléphone : le graphe s'y lit, il ne s'y écrit pas (README § 12). */
export const GRAPH_PHONE_STATUS_LABEL = 'GRAPHE · LECTURE AU TÉLÉPHONE'

const selectReading = derivedSelector(selectContentNodes, (nodes) => formatSceneReading(countSceneWords(nodes)))

/** « N MOTS · ≈ N MIN » : seul à suivre la frappe. */
function SceneReading() {
  return <span data-testid="scene-word-count">{useGraphStore(selectReading)}</span>
}

export function SceneStatusBar({
  hasScene,
  compact = false,
  contextDrawerAllowed = false,
  contextButtonRef,
  view,
  homeShown = null,
  lotDrawerAllowed = false,
  lotButtonRef,
  focusActive = false,
}: SceneStatusBarProps) {
  const filename = useGraphStore((s) => s.dialogueMetadata?.filename || s.documentId || null)
  const isGuest = useAuthStore(selectIsGuest)

  const touch = useSceneTouchTargets()
  const belowWide = useSceneNarrowerThan(SCENE_WIDE_QUERY)
  const game = usePlayGame(view === 'jouer' ? filename : null)
  const shown = hasScene && Boolean(filename)
  // Session pas encore connue : comme un invité.
  const readOnly = useSceneReadOnly() || isGuest
  const signedIn = shown && !isGuest
  const writer = shown && !readOnly
  // Mode Focus : ni problèmes, contexte, tokens, modèle, lot, aide de gestes ni compte de partie.
  const full = !(focusActive && shown)

  const ambiance = useSceneAmbiance()
  const ambianceStatus = ambianceStatusLabel(ambiance.level, shown ? ambiance.tint : null)

  const { ficheCount, tokensPerReply } = useSceneReplyEstimate({ enabled: writer && !compact })

  const staleReasons = useSearchStaleReasons()
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  // La recherche en cours est celle qui la refait.
  const searching = useSceneSearchStore((s) => Boolean(dialogueId && s.runs[dialogueId]))

  const contextOpen = useDrawerStore((s) => s.open?.kind === 'context')
  const openPopover = useSceneStatusPopoverStore((s) => s.open)
  // La barre démontée (sortie de la scène), aucun popover ne doit rester « ouvert ».
  useEffect(() => () => useSceneStatusPopoverStore.getState().close(), [])
  const toggle = useCallback((which: SceneStatusPopover) => {
    useDrawerStore.getState().closeDrawer()
    useSceneStatusPopoverStore.getState().toggle(which)
  }, [])
  const close = useCallback(() => useSceneStatusPopoverStore.getState().close(), [])
  const toggleContext = useCallback(() => {
    close()
    useDrawerStore.getState().toggleDrawer({ kind: 'context' })
  }, [close])
  const toggleHealth = useCallback(() => toggle('health'), [toggle])
  const toggleModel = useCallback(() => toggle('model'), [toggle])
  const toggleShortcuts = useCallback(() => toggle('shortcuts'), [toggle])

  return (
    <footer
      aria-label="État de la scène"
      data-testid="scene-status-bar"
      style={{
        height: touch ? SCENE_TOUCH_TARGET_PX : 28,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: touch ? (compact && view !== 'graphe' ? 0 : 8) : 20,
        padding: compact ? '0 9px 0 14px' : '0 20px',
        borderTop: `1px solid ${redesignHairline.standard}`,
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        color: redesignText.muted,
        whiteSpace: 'nowrap',
      }}
    >
      {shown && compact && view === 'jouer' ? (
        <>
          <span data-testid="scene-play-notice" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            PARTIE · N'ÉCRIT RIEN DANS LA SCÈNE
          </span>
          <span style={{ flex: 1 }} />
          <span data-testid="scene-play-count">{playCountLabel(countPlayedChoices(game.steps))}</span>
        </>
      ) : shown && compact && view === 'graphe' ? (
        <>
          {/* ↶ ↷ écrivent encore depuis cette vue : l'état d'enregistrement et le lot restent. */}
          {writer && <GraphSaveStatusIndicator activeDialogueFilename={filename} />}
          {writer && full && <SceneLotStatus drawerAllowed={lotDrawerAllowed} buttonRef={lotButtonRef} onBeforeToggle={close} />}
          <span data-testid="scene-graph-phone-notice" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {GRAPH_PHONE_STATUS_LABEL}
          </span>
          <span style={{ flex: 1 }} />
          <SceneShortcutsPopover
            open={openPopover === 'shortcuts'}
            onToggle={toggleShortcuts}
            onClose={close}
            compact
          />
        </>
      ) : (
        <>
          {shown && readOnly && (
            <span
              data-testid="scene-read-only"
              style={{ display: 'flex', alignItems: 'center', gap: 7, color: redesignText.body }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 6,
                  height: 6,
                  boxSizing: 'border-box',
                  borderRadius: 99,
                  border: `1.5px solid ${redesignText.secondary}`,
                }}
              />
              LECTURE SEULE
            </span>
          )}
          {writer && <GraphSaveStatusIndicator activeDialogueFilename={filename} />}
          {focusActive && shown && <span data-testid="scene-focus-status">{FOCUS_STATUS_LABEL}</span>}
          {signedIn && full && (
            <SceneHealthPopover
              open={openPopover === 'health'}
              onToggle={toggleHealth}
              onClose={close}
              compact={compact}
              view={view}
            />
          )}
          {!(signedIn && full && !compact) ? null : contextDrawerAllowed ? (
            <button
              ref={contextButtonRef}
              type="button"
              data-testid="scene-context-count"
              aria-expanded={contextOpen}
              aria-controls={CONTEXT_DRAWER_ID}
              aria-haspopup="dialog"
              onClick={toggleContext}
              style={{
                ...statusSegmentStyle(contextOpen, touch),
                color: contextOpen ? redesignText.strong : redesignText.muted,
              }}
            >
              {formatContextFiches(ficheCount)}
              {staleReasons.length > 0 && !searching && (
                <span title={staleSearchTitle(staleReasons)} style={{ color: statusColors.pending }}>
                  <span aria-hidden="true">▲ </span>À REFAIRE
                </span>
              )}
              {contextOpen && <span aria-hidden="true" style={{ color: redesignText.muted }}>▸</span>}
            </button>
          ) : (
            <span data-testid="scene-context-count">{formatContextFiches(ficheCount)}</span>
          )}
          {writer && full && !belowWide && tokensPerReply !== null && (
            <span data-testid="scene-tokens-per-reply">{formatTokensPerReply(tokensPerReply)}</span>
          )}
          {writer && full && (
            <SceneModelPopover
              open={openPopover === 'model'}
              onToggle={toggleModel}
              onClose={close}
              compact={compact}
            />
          )}
          {writer && full && (
            <SceneLotStatus drawerAllowed={lotDrawerAllowed} buttonRef={lotButtonRef} onBeforeToggle={close} />
          )}
          {/* De largeur nulle au départ : l'information cède sa place avant les libellés des commandes. */}
          <span style={{ flex: '1 1 0', minWidth: 0, display: 'flex', gap: 20 }}>
            <WholeItems style={{ flex: '1 1 0' }}>
              {writer && full && !compact && view === 'graphe' && (
                <span data-testid="scene-gesture-hint" style={{ display: 'contents', whiteSpace: 'pre' }}>
                  {GRAPH_GESTURES.map((gesture) => (
                    <span key={gesture}>{gesture}</span>
                  ))}
                </span>
              )}
              {full && !compact && ambianceStatus && (
                <span data-testid="scene-ambiance-status" style={{ marginLeft: view === 'graphe' ? 20 : 0 }}>
                  {ambianceStatus}
                </span>
              )}
            </WholeItems>
            {shown && !compact && (
              <WholeItems>
                {full && view === 'jouer' && (
                  <span data-testid="scene-play-count" style={{ marginRight: 20 }}>
                    {`PARTIE · ${playCountLabel(countPlayedChoices(game.steps))}`}
                  </span>
                )}
                <SceneReading />
              </WholeItems>
            )}
          </span>
          {!shown && homeShown && <span data-testid="scene-home-shown">{homeShown}</span>}
          {/* L'aide se lit aussi en invité ou en lecture seule (story 20.14). */}
          {shown && (
            <SceneShortcutsPopover
              open={openPopover === 'shortcuts'}
              onToggle={toggleShortcuts}
              onClose={close}
              compact={compact}
            />
          )}
        </>
      )}
    </footer>
  )
}

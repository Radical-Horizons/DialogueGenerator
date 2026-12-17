/**
 * Sections Éditer et Graphe de `/` : contexte GDD à gauche, section au centre, détail de la
 * fiche à droite, en trois panneaux redimensionnables. L'ancienne page Générer mène à la scène
 * (story 20.11, lot D : `DashboardRoute`).
 */
import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  type CSSProperties,
} from 'react'
import { useNavigate } from 'react-router-dom'
import { ContextSelector } from '../context/ContextSelector'
import { GDD_CONTEXT_PANEL_TITLE } from '../context/constants'
import { ContextDetail } from '../context/ContextDetail'
import { ResizablePanels, type ResizablePanelsRef } from '../shared/ResizablePanels'
import { Tabs } from '../shared/Tabs'
import { type UnityDialogueListRef } from '../unityDialogues/UnityDialogueList'
import { DialogueEditionTabContent } from './DialogueEditionTabContent'
import { GraphEditor } from '../graph/GraphEditor'
import { KeyboardShortcutsHelp } from '../shared/KeyboardShortcutsHelp'
import { buildSceneHref } from '../scene/shell/sceneRoute'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useGraphStore } from '../../store/graphStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useCommandPalette } from '../../hooks/useCommandPalette'
import { useViewportMode } from '../../hooks/useViewportMode'
import { useMobileShellKeyboardComfort } from '../../hooks/useMobileShellKeyboardComfort'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import {
  SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX,
  panelCollapseButtonChrome,
  panelHeaderMonoLabel,
  panelSideHeaderChrome,
} from '../../theme/responsiveChrome'
import { NarrowOverlayDrawer } from './NarrowOverlayDrawer'
import type { CharacterResponse, LocationResponse, ItemResponse, SpeciesResponse, CommunityResponse, UnityDialogueMetadata } from '../../types/api'
import { theme } from '../../theme'
import { redesignAccent, redesignFont, redesignHairline, redesignShadow, redesignText } from '../../theme/redesignTokens'
import { useUiLayoutStore, type CenterPanelTab } from '../../store/uiLayoutStore'
import { centerColumnRailPadding } from './railReserve'
import { readDialogueFromUrl, useDashboardUrlMirror } from '../../hooks/useDashboardUrlMirror'

type ContextItem = CharacterResponse | LocationResponse | ItemResponse | SpeciesResponse | CommunityResponse

function ChevronIcon({ direction, size = 16 }: { direction: 'left' | 'right'; size?: number }) {
  const isLeft = direction === 'left'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <path
        d={isLeft ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/**
 * Bouton d'en-tête pour replier un panneau latéral (desktop).
 * Icône chevron seule ; l'intention est portée par `aria-label` / `title`.
 */
function PanelCollapseButton({
  direction,
  chevronPosition,
  onClick,
  ariaLabel,
  density = 'comfortable',
}: {
  direction: 'left' | 'right'
  chevronPosition?: 'left' | 'right'
  onClick: () => void
  ariaLabel: string
  /** Desktop confortable = rail compact ; narrow = cible tactile FR119. */
  density?: 'comfortable' | 'narrow'
}) {
  const collapseChrome = panelCollapseButtonChrome[density]
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)

  const chevronSide = chevronPosition ?? direction
  const translateX = hovered ? (direction === 'left' ? -2 : 2) : 0

  // 1c : la maquette n'a aucune pastille cerclée dans les colonnes. Le repli
  // reste une affordance nécessaire (FR119) : il devient un chevron nu, qui ne
  // se dessine qu'au survol. Cible tactile conservée par `collapseChrome`.
  const scale = pressed ? 0.93 : 1
  const bg = hovered ? redesignHairline.subtle : 'transparent'
  const borderColor = 'transparent'
  const textColor = hovered ? theme.text.primary : redesignText.label

  const chevron = (
    <span style={{ transform: `translateX(${translateX}px)`, transition: 'transform var(--dg-motion-base, 160ms) ease', display: 'flex' }}>
      <ChevronIcon direction={direction} size={13} />
    </span>
  )

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setPressed(false) }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      title={ariaLabel}
      aria-label={ariaLabel}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.3rem',
        padding: collapseChrome.padding,
        minHeight: collapseChrome.minHeightPx,
        minWidth: collapseChrome.minWidthPx,
        boxSizing: 'border-box',
        borderRadius: 6,
        border: `1px solid ${borderColor}`,
        backgroundColor: bg,
        color: textColor,
        cursor: 'pointer',
        flexShrink: 0,
        justifyContent: 'center',
        transform: `scale(${scale})`,
        transition: 'all var(--dg-motion-base, 160ms) cubic-bezier(0.4, 0, 0.2, 1)',
      }}
    >
      {chevronSide === 'left' && chevron}
      {chevronSide === 'right' && chevron}
    </button>
  )
}

/**
 * Bouton flottant sur le bord du panneau central pour ré-ouvrir un panneau replié.
 * Pill vertical avec une ligne de texte rotée et halo coloré au hover.
 *
 * `anchor`:
 *  - `'center'` (défaut) : centré verticalement — mode comfortable (bureau).
 *  - `'bottom'` : ancré en bas à `bottomOffset`px du bord — mode narrow, évite de
 *    couvrir les onglets internes qui occupent le centre du panneau.
 */
function PanelExpandButton({
  side,
  label,
  onClick,
  ariaLabel,
  anchor = 'center',
  bottomOffset = 24,
}: {
  side: 'left' | 'right'
  label: string
  onClick: () => void
  ariaLabel: string
  /** Ancrage vertical du pill — 'center' (bureau) ou 'bottom' (narrow). */
  anchor?: 'center' | 'bottom'
  /** Distance du bas en px quand `anchor='bottom'`. */
  bottomOffset?: number
}) {
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)

  // Marque de survol, pas un bouton plein : l'accent `base`, jamais `fill`.
  const accentColor = redesignAccent.base
  const isActive = hovered || pressed
  const scale = pressed ? 0.94 : hovered ? 1.05 : 1
  const translateX = hovered ? (side === 'left' ? 2 : -2) : 0

  /* Transparence "très auto" :
   *   repos  → quasi invisible (15% opacité globale)
   *   hover/focus → pleinement visible (100%) avec halo accentué */
  const globalOpacity = isActive ? 1 : 0.38
  /* Fond opaque même au repos pour éviter que les éléments derrière (ex: flèche native du <select>)
   * transparaissent à travers le rail — seuls les textes/bords/ombres varient avec l'opacité globale. */
  const bg = isActive ? redesignAccent.ring : theme.background.primary
  const borderColor = isActive ? accentColor : theme.button.default.border
  const glow = isActive
    ? `0 0 18px ${redesignAccent.ring}, 0 6px 18px ${redesignShadow.a50}`
    : `0 2px 8px ${redesignShadow.a30}`

  const verticalStyle =
    anchor === 'bottom'
      ? { bottom: bottomOffset, transform: `scale(${scale}) translateX(${translateX}px)` }
      : { top: '50%', transform: `translateY(-50%) scale(${scale}) translateX(${translateX}px)` }

  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setPressed(false) }}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      title={ariaLabel}
      aria-label={ariaLabel}
      style={{
        position: 'absolute',
        [side]: 4,
        ...verticalStyle,
        zIndex: 50,
        width: 24,
        minWidth: 24,
        height: 56,
        minHeight: 56,
        borderRadius: 7,
        border: `1px solid ${borderColor}`,
        backgroundColor: bg,
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        color: isActive ? redesignText.strong : theme.text.secondary,
        cursor: 'pointer',
        boxShadow: glow,
        opacity: globalOpacity,
        transition: 'opacity var(--dg-motion-base, 160ms) ease, background-color var(--dg-motion-base, 160ms) ease, border-color var(--dg-motion-base, 160ms) ease, box-shadow var(--dg-motion-base, 160ms) ease, transform var(--dg-motion-fast, 100ms) cubic-bezier(0.4, 0, 0.2, 1)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        padding: '2px 0',
        overflow: 'hidden',
      }}
    >
      {/* ‹ › typographiques : rendu fiable, clairement distinct du ▼ des selects */}
      <span style={{ fontSize: 14, fontWeight: 900, lineHeight: 1, color: 'inherit', userSelect: 'none' }}>
        {side === 'left' ? '›' : '‹'}
      </span>
      <span
        style={{
          fontSize: '0.65rem',
          fontWeight: 700,
          letterSpacing: '0.04em',
          writingMode: 'vertical-rl',
          textOrientation: 'mixed',
          lineHeight: 1,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          color: 'inherit',
        }}
      >
        {label.slice(0, 3).toUpperCase()}
      </span>
    </button>
  )
}

const DETAILS_PANEL_TITLE = 'Détails'

export function Dashboard() {
  const navigate = useNavigate()
  const [selectedContextItem, setSelectedContextItem] = useState<ContextItem | null>(null)
  const [selectedContextHistoryStem, setSelectedContextHistoryStem] = useState<string | null>(null)
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false)
  // La navigation applicative est rendue par `Header` (barre supérieure de la
  // maquette) ; l'état vit donc dans le store, pas dans ce composant.
  const centerPanelTab = useUiLayoutStore((s) => s.centerPanelTab)
  const setCenterPanelTab = useUiLayoutStore((s) => s.setCenterPanelTab)
  const [selectedDialogue, setSelectedDialogue] = useState<UnityDialogueMetadata | null>(() => {
    const filename = centerPanelTab === 'edition' ? readDialogueFromUrl() : null
    if (!filename) return null
    return { filename, file_path: '', size_bytes: 0, modified_time: new Date().toISOString() }
  })
  /** Dialogue à rouvrir dans le graphe après F5, jusqu'à ce que le store en porte un. */
  const [graphDialogueToRestore, setGraphDialogueToRestore] = useState<string | null>(() =>
    centerPanelTab === 'graph' ? readDialogueFromUrl() : null
  )
  const dialogueListRef = useRef<UnityDialogueListRef>(null)

  const { loadDefaultConfig } = useContextConfigStore()
  const commandPalette = useCommandPalette()

  const dialogueMetadata = useGraphStore((s) => s.dialogueMetadata)
  const documentId = useGraphStore((s) => s.documentId)
  const graphDialogueFilename = dialogueMetadata?.filename?.trim() || documentId?.trim() || null

  useEffect(() => {
    if (graphDialogueFilename) setGraphDialogueToRestore(null)
  }, [graphDialogueFilename])

  useDashboardUrlMirror(
    centerPanelTab,
    centerPanelTab === 'edition'
      ? selectedDialogue?.filename ?? null
      : graphDialogueFilename ?? graphDialogueToRestore
  )

  // Boutons replier/déplier panneaux gauche & droite (layout 3 panneaux)
  const panelsRef = useRef<ResizablePanelsRef>(null)
  const expandedSizesRef = useRef<number[] | null>(null)
  const suppressSizesSyncRef = useRef(false)
  const [isLeftPanelCollapsed, setIsLeftPanelCollapsed] = useState(false)
  const [isRightPanelCollapsed, setIsRightPanelCollapsed] = useState(false)
  const viewportMode = useViewportMode()
  /** FR120 : &lt; 1024px — panneaux latéraux en overlay drawer, pas en colonnes compressées */
  const useNarrowSidePanels = viewportMode !== 'desktop'
  const { bottomInsetPx: keyboardBottomInsetPx } = useMobileShellKeyboardComfort(useNarrowSidePanels)
  const shellKeyboardInsetStyle = useMemo(
    (): CSSProperties => ({
      paddingBottom: keyboardBottomInsetPx,
      boxSizing: 'border-box',
    }),
    [keyboardBottomInsetPx]
  )
  /** Drawer narrow plein écran : ne pas réserver d’inset sous le canvas masqué par l’overlay. */
  const narrowDrawerObscuresCenter =
    useNarrowSidePanels && (!isLeftPanelCollapsed || !isRightPanelCollapsed)
  const centerColumnKeyboardStyle = useMemo(
    (): CSSProperties => ({
      paddingBottom: narrowDrawerObscuresCenter ? 0 : keyboardBottomInsetPx,
      boxSizing: 'border-box',
    }),
    [narrowDrawerObscuresCenter, keyboardBottomInsetPx]
  )
  const { ref: centerColumnRef, isNarrow: isNarrowCenterColumn } = useNarrowInlineSize(
    SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX,
    { measureParentClientWidth: true }
  )
  /** Densité adaptive conservée (FR118 17.6), transposée à l'étiquette mono. */
  const panelHeaderMonoLabelPx = isNarrowCenterColumn
    ? panelHeaderMonoLabel.narrowFontPx
    : panelHeaderMonoLabel.comfortableFontPx
  const panelSideHeaderPadding = isNarrowCenterColumn
    ? panelSideHeaderChrome.narrow.padding
    : panelSideHeaderChrome.comfortable.padding
  const panelCollapseDensity = isNarrowCenterColumn ? 'narrow' : 'comfortable'

  const lastViewportModeRef = useRef(viewportMode)
  const didApplyInitialViewportRef = useRef(false)
  
  // Charger la configuration par défaut au démarrage pour initialiser les fieldConfigs
  // Cela garantit que tous les navigateurs ont la même configuration initiale
  useEffect(() => {
    loadDefaultConfig().catch((err) => {
      console.warn('Erreur lors du chargement de la config par défaut au démarrage:', err)
    })
  }, [loadDefaultConfig])

  // Raccourcis clavier
  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        handler: () => {
          commandPalette.open()
        },
        description: 'Ouvrir la palette de commandes',
      },
      {
        key: 'ctrl+/',
        handler: () => {
          setIsHelpModalOpen(true)
        },
        description: 'Afficher l\'aide des raccourcis',
      },
      {
        // Story 20.14 : « ? » hors d'un champ ouvre la même aide (dans un champ, c'est un caractère).
        key: '?',
        handler: (event) => {
          if (!event.repeat) setIsHelpModalOpen(true)
        },
        description: 'Afficher les raccourcis',
        enabled: () => !isHelpModalOpen,
        preventDefault: true,
      },
      {
        key: 'escape',
        handler: () => {
          if (isHelpModalOpen) {
            setIsHelpModalOpen(false)
            return
          }
          if (useNarrowSidePanels) {
            if (!isLeftPanelCollapsed) {
              setIsLeftPanelCollapsed(true)
              return
            }
            if (!isRightPanelCollapsed) {
              setIsRightPanelCollapsed(true)
            }
          }
        },
        description: 'Fermer la fenêtre, le panneau, le popover ou le menu ouvert',
        enabled:
          isHelpModalOpen ||
          (useNarrowSidePanels && (!isLeftPanelCollapsed || !isRightPanelCollapsed)),
      },
    ],
    [
      isHelpModalOpen,
      useNarrowSidePanels,
      isLeftPanelCollapsed,
      isRightPanelCollapsed,
    ]
  )

  const applyCollapsedLayout = useCallback(
    (nextLeftCollapsed: boolean, nextRightCollapsed: boolean) => {
      const base = expandedSizesRef.current ?? panelsRef.current?.getSizes()
      if (!base || base.length < 3 || !panelsRef.current) return

      // 0% = panneau réellement replié (bouton sur la barre de séparation)
      const COLLAPSED_PCT = 0
      const leftSize = nextLeftCollapsed ? COLLAPSED_PCT : base[0]
      const rightSize = nextRightCollapsed ? COLLAPSED_PCT : base[2]
      const centerSize = Math.max(0, 100 - leftSize - rightSize)

      suppressSizesSyncRef.current = true
      panelsRef.current.setSizes([leftSize, centerSize, rightSize], { persist: false })
      // libère le verrou après le tick pour éviter d'écraser expandedSizesRef
      setTimeout(() => {
        suppressSizesSyncRef.current = false
      }, 0)
    },
    []
  )

  useEffect(() => {
    const isInitialApply = !didApplyInitialViewportRef.current
    if (!isInitialApply && lastViewportModeRef.current === viewportMode) return
    didApplyInitialViewportRef.current = true
    lastViewportModeRef.current = viewportMode

    if (!panelsRef.current) return

    // Capture expanded sizes once before forcing a responsive collapse
    if (viewportMode !== 'desktop' && !expandedSizesRef.current) {
      expandedSizesRef.current = panelsRef.current.getSizes()
    }

    if (viewportMode === 'mobile') {
      setIsLeftPanelCollapsed(true)
      setIsRightPanelCollapsed(true)
      applyCollapsedLayout(true, true)
      return
    }

    if (viewportMode === 'tablet') {
      setIsLeftPanelCollapsed(true)
      setIsRightPanelCollapsed(true)
      applyCollapsedLayout(true, true)
      return
    }

    // desktop: restore (do not persist; storage remains authoritative)
    setIsLeftPanelCollapsed(false)
    setIsRightPanelCollapsed(false)
    const restore = expandedSizesRef.current
    if (restore && restore.length >= 3) {
      suppressSizesSyncRef.current = true
      panelsRef.current.setSizes(restore, { persist: false })
      setTimeout(() => {
        suppressSizesSyncRef.current = false
      }, 0)
    }
  }, [viewportMode, applyCollapsedLayout])

  /**
   * Narrow : fermer les drawers au changement d’onglet central (génération / édition / graphe).
   * Évite un overlay modal au-dessus du graphe ou du flux génération (FR120 AC2).
   */
  useEffect(() => {
    if (viewportMode === 'desktop') return
    setIsLeftPanelCollapsed(true)
    setIsRightPanelCollapsed(true)
  }, [centerPanelTab, viewportMode])

  const toggleLeftPanel = useCallback(() => {
    const next = !isLeftPanelCollapsed
    if (!expandedSizesRef.current && panelsRef.current) {
      expandedSizesRef.current = panelsRef.current.getSizes()
    }
    if (viewportMode !== 'desktop' && !next) {
      setIsRightPanelCollapsed(true)
    }
    setIsLeftPanelCollapsed(next)
    if (viewportMode !== 'desktop') {
      applyCollapsedLayout(true, true)
    } else {
      applyCollapsedLayout(next, isRightPanelCollapsed)
    }
  }, [applyCollapsedLayout, isLeftPanelCollapsed, isRightPanelCollapsed, viewportMode])

  const toggleRightPanel = useCallback(() => {
    const next = !isRightPanelCollapsed
    if (!expandedSizesRef.current && panelsRef.current) {
      expandedSizesRef.current = panelsRef.current.getSizes()
    }
    if (viewportMode !== 'desktop' && !next) {
      setIsLeftPanelCollapsed(true)
    }
    setIsRightPanelCollapsed(next)
    if (viewportMode !== 'desktop') {
      applyCollapsedLayout(true, true)
    } else {
      applyCollapsedLayout(isLeftPanelCollapsed, next)
    }
  }, [applyCollapsedLayout, isLeftPanelCollapsed, isRightPanelCollapsed, viewportMode])

  /**
   * 2e : l'écran graphe n'a que trois zones — liste de dialogues, canvas, inspecteur.
   * Le contexte GDD et le panneau droit applicatif y feraient une quatrième et une
   * cinquième colonne, réduisant le canvas au quart de la place prévue. Ils se
   * replient à l'entrée sur l'onglet, une seule fois : les languettes doivent pouvoir
   * les rouvrir. L'état d'avant est restauré à la sortie.
   */
  const graphPanelsBeforeRef = useRef<{ left: boolean; right: boolean } | null>(null)
  useEffect(() => {
    if (viewportMode !== 'desktop') return
    if (centerPanelTab === 'graph') {
      if (graphPanelsBeforeRef.current === null) {
        graphPanelsBeforeRef.current = {
          left: isLeftPanelCollapsed,
          right: isRightPanelCollapsed,
        }
        if (!expandedSizesRef.current && panelsRef.current) {
          expandedSizesRef.current = panelsRef.current.getSizes()
        }
        setIsLeftPanelCollapsed(true)
        setIsRightPanelCollapsed(true)
        applyCollapsedLayout(true, true)
      }
    } else if (graphPanelsBeforeRef.current !== null) {
      const previous = graphPanelsBeforeRef.current
      graphPanelsBeforeRef.current = null
      setIsLeftPanelCollapsed(previous.left)
      setIsRightPanelCollapsed(previous.right)
      applyCollapsedLayout(previous.left, previous.right)
    }
  }, [
    centerPanelTab,
    viewportMode,
    applyCollapsedLayout,
    isLeftPanelCollapsed,
    isRightPanelCollapsed,
  ])

  // ── Mode écriture (écran 2c) ──────────────────────────────────────────────
  // Ctrl+\ bascule : les deux panneaux se replient, sortir restaure l'état d'avant.
  const writingMode = useUiLayoutStore((s) => s.writingMode)
  const panelsBeforeWritingRef = useRef<{ left: boolean; right: boolean } | null>(null)
  const collapsedStateRef = useRef({ left: isLeftPanelCollapsed, right: isRightPanelCollapsed })
  collapsedStateRef.current = { left: isLeftPanelCollapsed, right: isRightPanelCollapsed }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault()
        useUiLayoutStore.getState().toggleWritingMode()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (writingMode) {
      panelsBeforeWritingRef.current = { ...collapsedStateRef.current }
      if (!expandedSizesRef.current && panelsRef.current) {
        expandedSizesRef.current = panelsRef.current.getSizes()
      }
      setIsLeftPanelCollapsed(true)
      setIsRightPanelCollapsed(true)
      applyCollapsedLayout(true, true)
    } else if (panelsBeforeWritingRef.current) {
      const prev = panelsBeforeWritingRef.current
      panelsBeforeWritingRef.current = null
      setIsLeftPanelCollapsed(prev.left)
      setIsRightPanelCollapsed(prev.right)
      applyCollapsedLayout(prev.left, prev.right)
    }
  }, [writingMode, applyCollapsedLayout])


  const onContextItemSelected = useCallback(
    (item: ContextItem | null, historyStem?: string | null) => {
      setSelectedContextItem(item)
      setSelectedContextHistoryStem(item ? historyStem ?? null : null)
    },
    []
  )

  // « Générer la suite » de l'onglet Éditer : la vue Graphe de la scène, emplacement ouvert.
  const openContinuationInScene = useCallback(
    ({ filename, nodeId }: { filename: string; nodeId: string }) => {
      useWriteSlotStore.getState().requestPendingSlot({ filename, nodeId })
      navigate(buildSceneHref(filename, 'graphe'))
    },
    [navigate]
  )

  const detailsContent = (
    <div style={{ flex: 1, minHeight: 0, maxHeight: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '100%' }}>
      {selectedContextItem ? (
        <ContextDetail
          item={selectedContextItem}
          historyCategoryStem={selectedContextHistoryStem}
        />
      ) : (
        <div
          data-testid="details-empty"
          style={{
            padding: '2rem',
            textAlign: 'center',
            color: theme.text.secondary,
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          Sélectionnez un élément de contexte pour voir ses détails
        </div>
      )}
    </div>
  )

  return (
    <div
      data-dashboard-shell="true"
      style={{
        height: '100%',
        minHeight: 0,
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
    <ResizablePanels
      key={viewportMode}
      ref={panelsRef}
      storageKey={viewportMode === 'desktop' ? 'dashboard_panels' : undefined}
      defaultSizes={[20, 58, 22]}
      minSizes={
        viewportMode === 'mobile'
          ? [0, 320, 0]
          : viewportMode === 'tablet'
            ? [0, 400, 220]
            : [200, 400, 200]
      }
      direction="horizontal"
      style={{
        height: '100%',
        backgroundColor: theme.background.primary,
      }}
      onSizesChange={(sizes) => {
        if (suppressSizesSyncRef.current) return
        // On mémorise uniquement quand les deux panneaux sont dépliés
        if (!isLeftPanelCollapsed && !isRightPanelCollapsed) {
          expandedSizesRef.current = sizes
        }
      }}
    >
      {/* Panneau gauche: Sélection du contexte */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: theme.background.secondary,
          height: '100%',
          minHeight: 0,
          position: 'relative',
        }}
      >
        {!useNarrowSidePanels && !isLeftPanelCollapsed && (
          <ContextSelector
            onItemSelected={onContextItemSelected}
            // 1c : la colonne n'a pas de barre de titre — le repli se range au bout de
            // « CONTEXTE — N FICHES » plutôt que d'ouvrir une bande vide au-dessus de la liste.
            headerEnd={
              <PanelCollapseButton
                direction="left"
                onClick={toggleLeftPanel}
                ariaLabel="Replier le panneau gauche"
                density={panelCollapseDensity}
              />
            }
          />
        )}
      </div>

      {/* Panneau central: Édition / Graphe */}
      <div
        ref={centerColumnRef}
        style={{
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: theme.background.panel,
          height: '100%',
          position: 'relative',
          minWidth: 0,
          // Les rails de repli sont en overlay : la colonne leur réserve leur largeur là où
          // rien d'autre ne les protège (étroit, graphe). Mesures et règle : `railReserve.ts`.
          paddingLeft: centerColumnRailPadding({
            collapsed: isLeftPanelCollapsed,
            narrowOrGraph: useNarrowSidePanels || centerPanelTab === 'graph',
          }),
          paddingRight: centerColumnRailPadding({
            collapsed: isRightPanelCollapsed,
            narrowOrGraph: useNarrowSidePanels || centerPanelTab === 'graph',
          }),
          boxSizing: 'border-box',
          ...centerColumnKeyboardStyle,
        }}
      >
        {/* Rails latéraux — visibles quand un panneau est replié. */}
        {isLeftPanelCollapsed && (
          <PanelExpandButton
            side="left"
            label="GDD"
            onClick={toggleLeftPanel}
            ariaLabel="Déplier le panneau gauche"
          />
        )}
        {isRightPanelCollapsed && (
          <PanelExpandButton
            side="right"
            label={DETAILS_PANEL_TITLE}
            onClick={toggleRightPanel}
            ariaLabel="Déplier le panneau droit"
          />
        )}
        <Tabs
          variant="nav"
          // 1c : la navigation vit dans la barre supérieure, à côté du logo.
          // `Tabs` ne sert plus qu'à rendre le contenu de la section active.
          hideTabList
          tabs={[
            {
              id: 'edition',
              label: 'Éditer',
              content: (
                <DialogueEditionTabContent
                  selectedDialogue={selectedDialogue}
                  setSelectedDialogue={setSelectedDialogue}
                  dialogueListRef={dialogueListRef}
                  onGenerateContinuation={openContinuationInScene}
                />
              ),
            },
            {
              id: 'graph',
              label: 'Graphe',
              content: (
                <GraphEditor
                  routeDialogueId={
                    graphDialogueToRestore ? encodeURIComponent(graphDialogueToRestore) : undefined
                  }
                />
              ),
            },
          ]}
          activeTabId={centerPanelTab}
          onTabChange={(tabId) => setCenterPanelTab(tabId as CenterPanelTab)}
          keepAliveTabIds={['graph']}
          style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}
          contentStyle={{
            overflow: 'hidden',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
          }}
        />
      </div>

      {/* Panneau droit: détail de la fiche de contexte */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: theme.background.secondary,
          height: '100%',
          minHeight: 0,
          maxHeight: '100%',
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {useNarrowSidePanels || isRightPanelCollapsed ? (
          <div style={{ flex: 1, minHeight: 0 }} />
        ) : (
          <>
            <div
              style={{
                padding: panelSideHeaderPadding,
                paddingRight: '1.25rem',
                borderBottom: `1px solid ${theme.border.primary}`,
                backgroundColor: theme.background.panelHeader,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.5rem',
                flexShrink: 0,
                boxSizing: 'border-box',
              }}
            >
              <PanelCollapseButton
                direction="right"
                chevronPosition="right"
                onClick={toggleRightPanel}
                ariaLabel="Replier le panneau droit"
                density={panelCollapseDensity}
              />
              <div
                data-testid="right-panel-header-label"
                style={{
                  flex: '0 0 auto',
                  fontFamily: redesignFont.mono,
                  // FR118 (17.6) : densité adaptive de l'étiquette d'en-tête.
                  fontSize: `${panelHeaderMonoLabelPx}px`,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: redesignText.label,
                  whiteSpace: 'nowrap',
                }}
              >
                {DETAILS_PANEL_TITLE}
              </div>
            </div>
            <div
              data-testid="right-panel-keyboard-inset"
              style={{
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden',
                position: 'relative',
                ...shellKeyboardInsetStyle,
              }}
            >
              {detailsContent}
            </div>
          </>
        )}
      </div>

      <KeyboardShortcutsHelp
        isOpen={isHelpModalOpen}
        onClose={() => setIsHelpModalOpen(false)}
      />
    </ResizablePanels>

    {useNarrowSidePanels && !isLeftPanelCollapsed && (
      <NarrowOverlayDrawer
        open
        side="left"
        titleId="dashboard-narrow-gdd-title"
        title={GDD_CONTEXT_PANEL_TITLE}
        closeLabel="Fermer le panneau contexte GDD"
        onClose={() => setIsLeftPanelCollapsed(true)}
        contentBottomInsetPx={keyboardBottomInsetPx}
      >
        <ContextSelector onItemSelected={onContextItemSelected} />
      </NarrowOverlayDrawer>
    )}

    {useNarrowSidePanels && !isRightPanelCollapsed && (
      <NarrowOverlayDrawer
        open
        side="right"
        titleId="dashboard-narrow-details-title"
        title={DETAILS_PANEL_TITLE}
        closeLabel="Fermer le panneau détails"
        onClose={() => setIsRightPanelCollapsed(true)}
        contentBottomInsetPx={keyboardBottomInsetPx}
      >
        {detailsContent}
      </NarrowOverlayDrawer>
    )}
    </div>
  )
}

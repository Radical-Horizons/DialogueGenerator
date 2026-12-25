/**
 * Canvas principal du graphe avec ReactFlow.
 * Mode controlled (ADR-007) : nodes et edges proviennent exclusivement du store.
 * Les handlers événementiels sont délégués à useReactFlowHandlers.
 */
import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import type { CSSProperties, FocusEvent as ReactFocusEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import {
  redesignAccent,
  redesignBackdrop,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignNodeBorder,
  redesignRadius,
  redesignShadow,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import ReactFlow, {
  Background,
  MiniMap,
  useReactFlow,
  type Edge,
  type NodeChange,
  type ReactFlowInstance,
  type Node as ReactFlowNode,
  type NodeTypes,
  type Viewport,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { DialogueNode, TestNode, EndNode } from './nodes'
import { TextCardNode } from './nodes/TextCardNode'
import { TextCardCanvasHiddenContext, TextCardCanvasReadOnlyContext } from './nodes/textCardCanvasContext'
import { TextCardAmbianceProvider } from './nodes/textCardAmbiance'
import { useScenePhone } from '../scene/shell/useSceneBinderLayout'
import { UnreachedFrameNode } from './nodes/UnreachedFrameNode'
import { TextCardCanvasEffects } from './textCardCanvas'
import {
  entryCardId,
  focusCardInFlow,
  isInCardBlock,
  isPlacingCardFocus,
  moveFocusFromCard,
  precedesCardBlock,
} from './cardTabOrder'
import { bringCardIntoView, enterCreatedTextCard, enterTextCard } from './enterTextCard'
import { openCardWriteSlot } from '../scene/slot/slotModel'
import { responseLinkOfEdge, unlinkResponse } from '../scene/links/responseLink'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { lastInteractionWasKeyboard } from '../../utils/inputModality'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { useReplyComparisonStore } from '../../store/replyComparisonStore'
import { useVersionsDrawerStore } from '../../store/versionsDrawerStore'
import { useZoomTierMoveHandlers } from '../../hooks/useZoomTierMoveHandlers'
import {
  TEXT_CARD_DRAG_HANDLE_CLASS,
  TEXT_CARD_NODE_CLASS,
  textCardLabel,
  textCardsDirection,
  toTextCardEdges,
} from '../../utils/textCardLayout'
import { isTestBarId, isTextCardsWorkingLayout } from '../../utils/syncDocLayout'
import {
  absentOutcomeTargets,
  cardIdOf,
  GUTTER_EDGE_TYPE,
  gutterEnds,
  isOutcomeWritten,
  toGutterEdges,
  withoutAbsentOutcomes,
  type GutterEnd,
} from '../../utils/textCardGraph'
import { useTextCardGraph } from '../../hooks/useTextCardGraph'
import { StableLabelSmoothStepEdge } from './edges/StableLabelSmoothStepEdge'
import { GutterEdge } from './edges/GutterEdge'
import { OutcomePickerModal } from './OutcomePickerModal'
import { NodeContextMenu } from './NodeContextMenu'
import { PaneContextMenu } from './PaneContextMenu'
import { EdgeLabelEditModal } from './EdgeLabelEditModal'
import { DropChoiceModal } from './DropChoiceModal'
import { GenerationLoaderContent } from './GenerationLoaderContent'
import { ConfirmDialog } from '../shared/ConfirmDialog'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useAuthStore } from '../../store/authStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { theme } from '../../theme'
import { applyNodeFilters, applyEdgeFilters } from './graphFilterUtils'
import { useReactFlowHandlers } from '../../hooks/useReactFlowHandlers'
import {
  canvasEdgeStroke,
  EDGE_NEUTRAL_COLOR,
  EDGE_STROKE_WIDTH,
  highlightSelectedOutgoingEdges,
  markSelectedEdge,
  stableChoiceEdgeId,
  TEST_RESULT_EDGE_CONFIG,
  toRestingCanvasEdge,
  type TestOutcomeHandle,
} from '../../utils/graphEdgeBuilders'
import { useToast } from '../shared'
import { getErrorMessage } from '../../types/errors'
import { useLLMStore } from '../../store/llmStore'
import { outcomePortId, parseChoicePort } from '../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, isOpenTarget, type SlotChoice } from '../../utils/graphChoiceLabels'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { clampContextMenuToViewport } from '../../utils/contextMenuPlacement'
import {
  useCoarsePointerMatch,
  useGraphContextMenuLongPress,
} from '../../hooks/useGraphContextMenuLongPress'
import { GRAPH_VIEWPORT_INTERACTION_OPTIONS } from './graphViewportInteraction'
import {
  computeGraphMinimapSizePx,
  graphMinimapNodeColor,
  REACT_FLOW_MINIMAP_DEFAULT_HEIGHT,
  REACT_FLOW_MINIMAP_DEFAULT_WIDTH,
  sceneMinimapTitle,
} from './graphMinimapLayout'
import { GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX } from '../../theme/responsiveChrome'
import { getValidationHighlightKind } from '../../utils/graphStructuralValidation'
import { reuseUnchanged, sameSetOr, type ReuseCache } from '../../utils/reuseUnchanged'
import {
  findUnreachedGroups,
  isUnreachedFrameId,
  UNREACHED_FRAME_NODE_TYPE,
  unreachedFrameNodes,
} from '../../utils/unreachedGroups'
import { ZOOM_TIER_LABELS } from '../../utils/zoomTiers'

const sameViewport = (a: Viewport, b: Viewport) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.zoom - b.zoom) < 0.001

/** Nœud à centrer : sur les cartes, une barre de test vise la carte de sa réponse. */
const shownNodeId = (nodeId: string) =>
  useUiLayoutStore.getState().textCards ? cardIdOf(nodeId, useGraphStore.getState().nodes) : nodeId

const choicesOfNode = (nodeId: string): SlotChoice[] =>
  (useGraphStore.getState().nodes.find((node) => node.id === nodeId)?.data?.choices ?? []) as SlotChoice[]

/** Réponse telle que sa carte la montre : une issue vers une carte disparue y est vide. */
function shownChoice(nodeId: string, choiceIndex: number): SlotChoice | undefined {
  const { nodes } = useGraphStore.getState()
  const node = nodes.find((candidate) => candidate.id === nodeId)
  if (!node) return undefined
  const shown = withoutAbsentOutcomes(node, new Set(nodes.map((candidate) => candidate.id)))
  return (shown.data?.choices as SlotChoice[] | undefined)?.[choiceIndex]
}

/** Module-level so React keeps the same component identity across GraphCanvas re-renders. */
const GraphCanvasInner = memo(function GraphCanvasInner({ hidden }: { hidden: boolean }) {
  const reactFlowInstance = useReactFlow()
  const instanceRef = useRef(reactFlowInstance)
  instanceRef.current = reactFlowInstance
  const { fitView, getNode } = reactFlowInstance
  const setSelectedNodeInner = useGraphStore((s) => s.setSelectedNode)
  const setHighlightedNodesInner = useGraphStore((s) => s.setHighlightedNodes)
  const isGraphLoading = useGraphStore((s) => s.isLoading)
  const documentId = useGraphStore((s) => s.documentId)
  const alreadyFitForDocumentIdRef = useRef<string | null>(null)

  /**
   * Garde des ajustements automatiques (chargement, mesure des nœuds) : un ajustement différé ne
   * se joue plus si la vue a bougé depuis le dernier ajustement automatique (zoom, recentrage,
   * AJUSTER) ou si un recentrage (`focusNode`) a été servi pour ce document. Vécu en 18.6 : un
   * `pendingFitView` repassait la vue au palier « lire » et démontait le champ en pleine frappe.
   */
  const autoFitGuardRef = useRef<{ viewport: Viewport | null; focusServed: boolean }>({
    viewport: null,
    focusServed: false,
  })
  useEffect(() => {
    autoFitGuardRef.current = { viewport: null, focusServed: false }
  }, [documentId])

  /** `reference` : la vue au moment de la demande, tant qu'aucun ajustement automatique n'a eu lieu. */
  const runAutoFit = useCallback((reference: Viewport | null) => {
    const instance = instanceRef.current
    if (!instance) return
    const guard = autoFitGuardRef.current
    if (guard.focusServed) return
    const readViewport = typeof instance.getViewport === 'function' ? () => instance.getViewport() : null
    const expected = guard.viewport ?? reference
    if (readViewport && expected && !sameViewport(readViewport(), expected)) return
    // Durée 0 : la vue de référence se relève juste après, sans animation en cours.
    instance.fitView({ padding: 0.2, duration: 0 })
    if (readViewport) guard.viewport = readViewport()
  }, [])

  const currentViewport = useCallback((): Viewport | null => {
    const instance = instanceRef.current
    return instance && typeof instance.getViewport === 'function' ? instance.getViewport() : null
  }, [])

  // Fit view once per dialogue when load has finished. Signal: !isGraphLoading + documentId (not nodesLength).
  // Double rAF runs after layout so React Flow has measured nodes; ref prevents duplicate fit per document.
  // Masqué (vue Script), le canvas mesure 0×0 : l'ajustement attend qu'il s'affiche.
  useEffect(() => {
    if (isGraphLoading || !documentId || hidden) return
    if (alreadyFitForDocumentIdRef.current === documentId) return
    alreadyFitForDocumentIdRef.current = documentId
    // Affiché pour une réplique demandée (CTRL+CLIC du Script) : son centrage prime.
    if (useGraphViewStore.getState().focusQueue.length > 0) return
    const documentIdToFit = documentId
    const reference = currentViewport()
    const runFitView = () => {
      if (useGraphStore.getState().documentId !== documentIdToFit) return
      runAutoFit(reference)
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(runFitView)
    })
    window.setTimeout(runFitView, 150)
  }, [isGraphLoading, documentId, hidden, runAutoFit, currentViewport])

  const focusHeadId = useGraphViewStore((s) => s.focusQueue[0] ?? null)
  const fitViewTimeoutRef = useRef<number | null>(null)
  useEffect(() => {
    // Masqué, le canvas mesure 0×0 : la demande attend son affichage.
    if (!focusHeadId || hidden) return
    useGraphViewStore.getState().dequeueFocus()
    // Seul un focus suivant annule le recentrage en attente. Pas de nettoyage d'effet :
    // `dequeueFocus` fait passer `focusHeadId` à null, et ce re-rendu annulait le
    // minuteur avant son échéance — sélection sans recentrage.
    if (fitViewTimeoutRef.current !== null) {
      window.clearTimeout(fitViewTimeoutRef.current)
      fitViewTimeoutRef.current = null
    }
    const node = getNode(shownNodeId(focusHeadId))
    if (node) {
      autoFitGuardRef.current.focusServed = true
      setHighlightedNodesInner([node.id])
      setSelectedNodeInner(node.id)
      fitViewTimeoutRef.current = window.setTimeout(() => {
        fitViewTimeoutRef.current = null
        fitView({ nodes: [node], duration: 300, padding: 0.3 })
      }, 100)
    }
  }, [focusHeadId, hidden, getNode, fitView, setSelectedNodeInner, setHighlightedNodesInner])
  useEffect(
    () => () => {
      if (fitViewTimeoutRef.current !== null) window.clearTimeout(fitViewTimeoutRef.current)
    },
    []
  )

  const pendingFitViewNodeIds = useGraphViewStore((s) => s.pendingFitViewNodeIds)
  useEffect(() => {
    if (!pendingFitViewNodeIds || pendingFitViewNodeIds.length === 0) return
    useGraphViewStore.getState().clearFitViewNodeIdsRequest()
    const nodeObjects = pendingFitViewNodeIds
      .map((id) => getNode(shownNodeId(id)))
      .filter((n): n is ReactFlowNode => n != null)
    if (nodeObjects.length > 0) {
      fitView({ nodes: nodeObjects, padding: 0.2, duration: 300 })
    }
  }, [pendingFitViewNodeIds, getNode, fitView])

  const pendingFitView = useGraphViewStore((s) => s.pendingFitView)
  useEffect(() => {
    if (!pendingFitView || hidden) return
    useGraphViewStore.getState().clearFitView()
    const reference = currentViewport()
    requestAnimationFrame(() => {
      requestAnimationFrame(() => runAutoFit(reference))
    })
    const timeoutId = window.setTimeout(() => runAutoFit(reference), 120)
    return () => window.clearTimeout(timeoutId)
  }, [pendingFitView, hidden, runAutoFit, currentViewport])

  return null
})

const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 120, zoom: 1 }
/** Bouton de la barrette de zoom (ecran 2e) : carre, sans contour propre. */
const graphZoomBarButtonStyle: CSSProperties = {
  width: 28,
  height: '100%',
  border: 'none',
  background: 'none',
  color: redesignText.secondary,
  cursor: 'pointer',
  fontSize: '13px',
  lineHeight: 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
}

/** Entrée texte mono de la barrette (« AJUSTER », « CARTE »), séparée par un filet. */
const graphZoomBarTextButtonStyle: CSSProperties = {
  ...graphZoomBarButtonStyle,
  width: 'auto',
  padding: '0 10px',
  borderLeft: `1px solid ${redesignHairline.standard}`,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.09em',
  textTransform: 'uppercase',
}

/** Barrette de zoom de la scène (board `Graphe`) : à droite, au-dessus de la carte. */
const sceneZoomBarButtonStyle: CSSProperties = {
  width: 30,
  height: 28,
  border: 'none',
  background: 'transparent',
  color: redesignText.body,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 'inherit',
}

/** Carte de la scène : cadre 196 × 118, 9 px de marge, titre mono puis le plan. */
const SCENE_MINIMAP = { right: 20, bottom: 20, width: 196, height: 118, padding: 9, titleHeight: 13, gap: 5 }
const SCENE_ZOOM_BAR_BOTTOM_ABOVE_MINIMAP = SCENE_MINIMAP.bottom + SCENE_MINIMAP.height + 10

/** Couleur d'un nœud sur la carte de la scène : neutre, accent pour la sélection, cadres absents. */
function sceneMinimapNodeColor(node: ReactFlowNode): string {
  if (node.type === UNREACHED_FRAME_NODE_TYPE) return 'transparent'
  if (node.selected) return redesignAccent.base
  return redesignNodeBorder.strong
}

interface SceneCanvasChromeProps {
  zoom: number
  tierLabel: string
  /** Canvas étroit : compteur seul (le pincement fait le reste, FR119), pas de carte. */
  narrow: boolean
  /** Répliques du document. */
  replyCount: number
  onZoomOut: () => void
  onZoomIn: () => void
  onFit: () => void
}

/**
 * Chrome du canvas de la scène (story 20.7, lot B ; board `Graphe`) : barrette
 * « − 100 % · ÉCRIRE + │ AJUSTER » à droite, au-dessus de la carte « CARTE · n RÉPLIQUES »,
 * toujours affichée. Le palier est celui posé à la fin du geste, jamais image par image.
 */
function SceneCanvasChrome({ zoom, tierLabel, narrow, replyCount, onZoomOut, onZoomIn, onFit }: SceneCanvasChromeProps) {
  const inner = SCENE_MINIMAP.padding + 1
  return (
    <>
      <div
        data-testid="graph-zoom-bar"
        data-export-exclude
        aria-label="Zoom"
        style={{
          position: 'absolute',
          right: SCENE_MINIMAP.right,
          bottom: narrow ? SCENE_MINIMAP.bottom : SCENE_ZOOM_BAR_BOTTOM_ABOVE_MINIMAP,
          zIndex: 5,
          display: 'flex',
          alignItems: 'center',
          height: 30,
          boxSizing: 'border-box',
          border: `1px solid ${redesignControl.border}`,
          borderRadius: redesignRadius.control,
          background: redesignSurface.canvasOverlay,
          fontFamily: redesignFont.mono,
          fontSize: '10.5px',
          letterSpacing: '0.05em',
          color: redesignText.body,
          overflow: 'hidden',
        }}
      >
        {!narrow && (
          <button type="button" aria-label="Dézoomer" onClick={onZoomOut} style={sceneZoomBarButtonStyle}>
            −
          </button>
        )}
        <span data-testid="graph-zoom-level" style={{ padding: narrow ? '0 9px' : '0 5px', whiteSpace: 'nowrap' }}>
          {`${Math.round(zoom * 100)} % · ${tierLabel}`}
        </span>
        {!narrow && (
          <>
            <button type="button" aria-label="Zoomer" onClick={onZoomIn} style={sceneZoomBarButtonStyle}>
              +
            </button>
            <span aria-hidden="true" style={{ width: 1, height: 18, background: redesignControl.border }} />
            <button
              type="button"
              onClick={onFit}
              style={{ ...sceneZoomBarButtonStyle, width: 'auto', padding: '0 9px', letterSpacing: 'inherit' }}
            >
              AJUSTER
            </button>
          </>
        )}
      </div>
      {!narrow && (
        <>
          <div
            data-testid="graph-scene-minimap"
            data-export-exclude
            aria-label="Carte du graphe"
            role="group"
            style={{
              position: 'absolute',
              right: SCENE_MINIMAP.right,
              bottom: SCENE_MINIMAP.bottom,
              zIndex: 4,
              width: SCENE_MINIMAP.width,
              height: SCENE_MINIMAP.height,
              boxSizing: 'border-box',
              padding: SCENE_MINIMAP.padding,
              border: `1px solid ${redesignControl.border}`,
              borderRadius: redesignRadius.control,
              background: redesignSurface.canvasOverlayStrong,
              pointerEvents: 'none',
            }}
          >
            <span
              data-testid="graph-scene-minimap-title"
              style={{
                display: 'block',
                fontFamily: redesignFont.mono,
                fontSize: '10px',
                lineHeight: `${SCENE_MINIMAP.titleHeight}px`,
                letterSpacing: '0.1em',
                color: redesignText.label,
                whiteSpace: 'nowrap',
              }}
            >
              {sceneMinimapTitle(replyCount)}
            </span>
          </div>
          <MiniMap
            nodeColor={sceneMinimapNodeColor}
            nodeBorderRadius={2}
            maskColor={redesignSurface.canvasMask}
            style={{
              position: 'absolute',
              right: SCENE_MINIMAP.right + inner,
              bottom: SCENE_MINIMAP.bottom + inner,
              margin: 0,
              zIndex: 5,
              width: SCENE_MINIMAP.width - 2 * inner,
              height: SCENE_MINIMAP.height - 2 * inner - SCENE_MINIMAP.titleHeight - SCENE_MINIMAP.gap,
              background: 'transparent',
            }}
          />
        </>
      )}
    </>
  )
}

const SNAP_GRID: [number, number] = [15, 15]
const NODE_DRAG_THRESHOLD_PX = 2

export interface GraphCanvasProps {
  /** Canvas monté mais masqué (vue Script) : aucune suppression au clavier, ajustement différé. */
  hidden?: boolean
}

/** Focus venu du clavier (`:focus-visible`) ; un moteur qui ignore le sélecteur compte comme clavier. */
function hasKeyboardFocus(element: HTMLElement): boolean {
  try {
    return element.matches(':focus-visible')
  } catch {
    return true
  }
}

export const GraphCanvas = memo(function GraphCanvas({ hidden = false }: GraphCanvasProps) {
  const {
    nodes: storeNodes,
    edges: storeEdges,
    graphFilters,
    selectedNodeId,
    selectedNodeIds,
    validationErrors,
    highlightedNodeIds,
    highlightedCycleNodes,
    documentId,
    createEmptyNode,
    addNode,
    applyAutoLayout,
    connectNodes,
    linkTestOutcome,
    disconnectNodes,
    setSelectedNode,
    generateFromNode,
    isGenerating,
  } = useGraphStore(
    useShallow((s) => ({
      nodes: s.nodes,
      edges: s.edges,
      graphFilters: s.graphFilters,
      selectedNodeId: s.selectedNodeId,
      selectedNodeIds: s.selectedNodeIds,
      validationErrors: s.validationErrors,
      highlightedNodeIds: s.highlightedNodeIds,
      highlightedCycleNodes: s.highlightedCycleNodes,
      documentId: s.documentId,
      createEmptyNode: s.createEmptyNode,
      addNode: s.addNode,
      applyAutoLayout: s.applyAutoLayout,
      connectNodes: s.connectNodes,
      linkTestOutcome: s.linkTestOutcome,
      disconnectNodes: s.disconnectNodes,
      setSelectedNode: s.setSelectedNode,
      generateFromNode: s.generateFromNode,
      isGenerating: s.isGenerating,
    }))
  )
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const sceneReadOnly = useSceneReadOnly()
  const versionsAllowed = useVersionsDrawerStore((s) => s.drawerAllowed)
  const comparisonAllowed = useReplyComparisonStore((s) => s.allowed)
  const showGraphMinimap = useUiLayoutStore((s) => s.showGraphMinimap)
  const toggleGraphMinimap = useUiLayoutStore((s) => s.toggleGraphMinimap)
  // Cartes de texte de la scène (story 20.7), posé par `GraphEditor mode="scene"`.
  const textCards = useUiLayoutStore((s) => s.textCards)
  // Graphe d'une scène au téléphone (story 20.18 lot A, README § 12) : en lecture, comme un invité ;
  // repassé à 768 px ou plus, il redevient éditable sans rechargement.
  const phone = useScenePhone()
  const canvasReadOnly = textCards && phone
  const canvasLocked = isGuest || canvasReadOnly
  const zoomTierHandlers = useZoomTierMoveHandlers()
  const zoomTier = useGraphViewStore((s) => s.zoomTier)
  // Nœuds du document, pas ceux du canvas : répliques comptées sur la carte, jamais atteintes.
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const documentReplyCount = Array.isArray(documentNodes) ? documentNodes.length : 0

  const cardGraph = useTextCardGraph(textCards, storeNodes, storeEdges)
  const visibleStoreNodes = useMemo(
    () => applyNodeFilters(cardGraph.nodes, graphFilters),
    [cardGraph.nodes, graphFilters]
  )
  const previousNodeIdsRef = useRef<Set<string> | null>(null)
  const visibleStoreNodeIds = useMemo(() => {
    const ids = new Set(visibleStoreNodes.map((n) => n.id))
    // Cartes : mêmes nœuds visibles, mêmes liens visibles (20.2).
    previousNodeIdsRef.current = textCards ? sameSetOr(previousNodeIdsRef.current, ids) : ids
    return previousNodeIdsRef.current
  }, [textCards, visibleStoreNodes])
  const visibleStoreEdges = useMemo(
    () => applyEdgeFilters(cardGraph.edges, visibleStoreNodeIds),
    [cardGraph.edges, visibleStoreNodeIds]
  )
  const incomingEdgeColorByTarget = useMemo(() => {
    const byTarget = new Map<string, string>()
    const edgesByTarget = new Map<string, typeof visibleStoreEdges>()
    for (const edge of visibleStoreEdges) {
      const list = edgesByTarget.get(edge.target) ?? []
      list.push(edge)
      edgesByTarget.set(edge.target, list)
    }
    for (const [targetId, targetEdges] of edgesByTarget.entries()) {
      const preferred = [...targetEdges].sort((a, b) => a.id.localeCompare(b.id))[0]
      // Couleur au repos, hors sélection : le handle d'un enfant ne s'allume pas quand son parent est sélectionné.
      byTarget.set(targetId, canvasEdgeStroke(preferred, null))
    }
    return byTarget
  }, [visibleStoreEdges])

  const [menu, setMenu] = useState<{
    id: string
    top: number
    left: number
    right?: number
    bottom?: number
  } | null>(null)
  const [paneMenu, setPaneMenu] = useState<{
    top: number
    left: number
    position: { x: number; y: number } | undefined
  } | null>(null)
  const reactFlowInstanceRef = useRef<ReactFlowInstance | null>(null)
  const toast = useToast()
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT)
  const ref = useRef<HTMLDivElement>(null)
  const [isNarrowCanvas, setIsNarrowCanvas] = useState(false)
  const [minimapSize, setMinimapSize] = useState({
    width: REACT_FLOW_MINIMAP_DEFAULT_WIDTH,
    height: REACT_FLOW_MINIMAP_DEFAULT_HEIGHT,
  })
  const suppressNextPaneClickRef = useRef(false)
  const coarsePointer = useCoarsePointerMatch()

  const [dropChoiceMenu, setDropChoiceMenu] = useState<{
    sourceNodeId: string
    sourceHandleId: string
    position: { x: number; y: number }
  } | null>(null)
  /** Lien tiré d'une réponse testée entière : sa cible attend que l'auteur dise quelle issue. */
  const [outcomeRequest, setOutcomeRequest] = useState<{
    sourceNodeId: string
    choiceIndex: number
    target: { nodeId: string } | { position: { x: number; y: number } }
  } | null>(null)
  const [showContextMenuGenerationLoader, setShowContextMenuGenerationLoader] = useState(false)

  const fitViewRequestedAfterDimensionsRef = useRef(false)
  /** Dernière carte qui a eu le focus (lot B 18.9) : la carte d'entrée du bloc ; les ids se répètent d'un dialogue à l'autre. */
  const lastFocusedCardRef = useRef<string | null>(null)
  /** Fil des cartes choisi d'un clic, que Suppr ou Retour arrière délie. */
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  useEffect(() => {
    fitViewRequestedAfterDimensionsRef.current = false
    lastFocusedCardRef.current = null
    setSelectedEdgeId(null)
  }, [documentId])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    useGraphViewStore.getState().registerCanvasElement(el)
    const measure = () => {
      setIsNarrowCanvas(el.clientWidth < GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX)
      const next = computeGraphMinimapSizePx(el.clientWidth, el.clientHeight)
      if (next) setMinimapSize(next)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      ro.disconnect()
      useGraphViewStore.getState().registerCanvasElement(null)
    }
  }, [])

  const handleChoiceDropOnPane = useCallback(
    (position: { x: number; y: number }, pending: { sourceNodeId: string; sourceHandleId: string }) => {
      const port = textCards
        ? parseChoicePort(pending.sourceNodeId, pending.sourceHandleId, useGraphStore.getState().nodes)
        : undefined
      const choice = port && choicesOfNode(pending.sourceNodeId)[port.choiceIndex]
      if (port && !port.outcome && choice && choiceHasNonemptyTest(choice)) {
        setOutcomeRequest({ sourceNodeId: pending.sourceNodeId, choiceIndex: port.choiceIndex, target: { position } })
        return
      }
      setDropChoiceMenu({ ...pending, position })
    },
    [textCards]
  )
  const handleOutcomeNeeded = useCallback(
    (pending: { sourceNodeId: string; choiceIndex: number }, nodeId: string) =>
      setOutcomeRequest({ ...pending, target: { nodeId } }),
    []
  )

  const getFlowPosition = useCallback((event: MouseEvent | TouchEvent) => {
    const clientX = 'changedTouches' in event ? event.changedTouches[0].clientX : event.clientX
    const clientY = 'changedTouches' in event ? event.changedTouches[0].clientY : event.clientY
    return reactFlowInstanceRef.current?.screenToFlowPosition({ x: clientX, y: clientY }) ?? { x: 0, y: 0 }
  }, [])

  const {
    edgeIdsToDelete,
    edgeLabelEdit,
    setEdgeLabelEdit,
    onNodesChange,
    onEdgesChange,
    onConfirmDeleteEdges,
    onCancelDeleteEdges,
    onNodeClick,
    onNodeDoubleClick,
    onPaneClick: onPaneClickBase,
    onConnect,
    onConnectStart,
    onConnectEnd,
    isValidConnection,
    onNodeDragStart,
    onNodeDragStop,
    handleEdgeLabelConfirm,
  } = useReactFlowHandlers(fitViewRequestedAfterDimensionsRef, {
    getFlowPosition,
    onChoiceDropOnPane: handleChoiceDropOnPane,
    onOutcomeNeeded: handleOutcomeNeeded,
    flowContainerRef: ref,
  })

  const dropPort = dropChoiceMenu
    ? parseChoicePort(dropChoiceMenu.sourceNodeId, dropChoiceMenu.sourceHandleId, storeNodes)
    : undefined
  const choiceIndexFromDrop = dropPort?.choiceIndex
  const dropOutcome = dropPort?.outcome
  // Tirer d'un port d'issue n'écrit que cette issue (story 20.8 lot B) ; déjà écrite, rien à générer.
  const dropOutcomeConfig = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === dropPort?.outcome)
  const dropOutcomeOpen =
    dropChoiceMenu && dropPort && dropOutcomeConfig
      ? isOpenTarget(shownChoice(dropChoiceMenu.sourceNodeId, dropPort.choiceIndex)?.[dropOutcomeConfig.field])
      : false
  const requestedChoice = outcomeRequest
    ? shownChoice(outcomeRequest.sourceNodeId, outcomeRequest.choiceIndex)
    : undefined
  const writtenOutcomes = TEST_RESULT_EDGE_CONFIG.filter(({ field }) =>
    isOutcomeWritten(requestedChoice?.[field])
  ).map(({ handleId }) => handleId)

  const handleOutcomePicked = useCallback(
    (outcome: TestOutcomeHandle) => {
      if (!outcomeRequest) return
      const { sourceNodeId, choiceIndex, target } = outcomeRequest
      setOutcomeRequest(null)
      if ('nodeId' in target) {
        linkTestOutcome(sourceNodeId, choiceIndex, outcome, target.nodeId)
        return
      }
      const choice = choicesOfNode(sourceNodeId)[choiceIndex] as { choiceId?: string } | undefined
      if (!choice) return
      setDropChoiceMenu({
        sourceNodeId,
        sourceHandleId: outcomePortId(choiceKeyOf(choice, choiceIndex), outcome),
        position: target.position,
      })
    },
    [outcomeRequest, linkTestOutcome]
  )

  const handleDropChoiceCreateEmpty = useCallback(() => {
    if (!dropChoiceMenu || choiceIndexFromDrop === undefined) return
    const state = useGraphStore.getState()
    const sourceNode = state.nodes.find((n) => n.id === dropChoiceMenu.sourceNodeId)
    const choices = (sourceNode?.data?.choices ?? []) as Array<{ targetNode?: string; choiceId?: string }>
    const currentChoice = choices[choiceIndexFromDrop]
    const stableId = currentChoice?.choiceId ?? `__idx_${choiceIndexFromDrop}`
    const edgeId = stableChoiceEdgeId(dropChoiceMenu.sourceNodeId, stableId)
    const node = createEmptyNode(dropChoiceMenu.position)
    state.runAsSingleUndoStep(() => {
      if (dropOutcome) {
        addNode(node)
        linkTestOutcome(dropChoiceMenu.sourceNodeId, choiceIndexFromDrop, dropOutcome, node.id)
        return
      }
      if (currentChoice?.targetNode && currentChoice.targetNode !== 'END' && state.edges.some((e) => e.id === edgeId)) {
        disconnectNodes(edgeId)
      }
      addNode(node)
      connectNodes(dropChoiceMenu.sourceNodeId, node.id, choiceIndexFromDrop, 'choice', dropChoiceMenu.sourceHandleId)
    })
    if (!enterCreatedTextCard(node.id)) setSelectedNode(node.id)
    setDropChoiceMenu(null)
  }, [dropChoiceMenu, choiceIndexFromDrop, dropOutcome, createEmptyNode, addNode, connectNodes, linkTestOutcome, disconnectNodes, setSelectedNode])

  const handleDropChoiceGenerate = useCallback(async () => {
    if (!dropChoiceMenu || choiceIndexFromDrop === undefined) return
    // Sur les cartes, le port d'une réponse ouverte n'a pas de « À ÉCRIRE » au palier « écrire »
    // (board `Graphe`) : ce menu est le geste qui y mène à l'emplacement (story 20.11 lot B).
    if (textCards) {
      setDropChoiceMenu(null)
      openCardWriteSlot(dropChoiceMenu.sourceNodeId, choiceIndexFromDrop, dropOutcome ?? null)
      return
    }
    if (dropOutcome) {
      // L'issue tirée seule (story 20.8 lot B) : son emplacement, dans la vue Graphe de la scène.
      setDropChoiceMenu(null)
      useGraphViewStore.getState().requestWriteSlot(dropChoiceMenu.sourceNodeId, choiceIndexFromDrop, dropOutcome)
      return
    }
    try {
      const instructions = 'Continue la conversation de manière naturelle'
      const result = await generateFromNode(dropChoiceMenu.sourceNodeId, instructions, {
        llm_model_identifier: useLLMStore.getState().model,
        target_choice_index: choiceIndexFromDrop,
      })
      toast('Nœud généré avec succès', 'success', 2000)
      if (result.nodeId) {
        setSelectedNode(result.nodeId)
        useGraphViewStore.getState().focusNode(result.nodeId)
      }
      setDropChoiceMenu(null)
    } catch (err) {
      toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
    }
  }, [dropChoiceMenu, choiceIndexFromDrop, dropOutcome, textCards, generateFromNode, setSelectedNode, toast])

  const handleGenerateFromTestNode = useCallback(
    async (testNodeId: string) => {
      setShowContextMenuGenerationLoader(true)
      try {
        const instructions = 'Continue la conversation de manière naturelle'
        const result = await generateFromNode(testNodeId, instructions, {
          llm_model_identifier: useLLMStore.getState().model,
        })
        toast('Nœud généré avec succès', 'success', 2000)
        if (result.nodeId) {
          setSelectedNode(result.nodeId)
          useGraphViewStore.getState().focusNode(result.nodeId)
        }
      } catch (err) {
        toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
      } finally {
        setShowContextMenuGenerationLoader(false)
      }
    },
    [generateFromNode, setSelectedNode, toast]
  )

  const openContextMenuAt = useCallback((nodeId: string, clientX: number, clientY: number) => {
    const { left, top } = clampContextMenuToViewport(clientX, clientY, 200, 220)
    setPaneMenu(null)
    setMenu({ id: nodeId, top, left, right: undefined, bottom: undefined })
  }, [])

  const openPaneContextMenuAt = useCallback((clientX: number, clientY: number) => {
    const { left, top } = clampContextMenuToViewport(clientX, clientY, 180, 90)
    const position = reactFlowInstanceRef.current?.screenToFlowPosition({
      x: clientX,
      y: clientY,
    })
    setMenu(null)
    setPaneMenu({ top, left, position })
  }, [])

  const longPress = useGraphContextMenuLongPress({
    enabled: coarsePointer && !canvasReadOnly,
    onNodeLongPress: (nodeId, x, y) => {
      suppressNextPaneClickRef.current = true
      openContextMenuAt(nodeId, x, y)
    },
    onPaneLongPress: (x, y) => {
      suppressNextPaneClickRef.current = true
      openPaneContextMenuAt(x, y)
    },
  })

  const onNodeContextMenu = (event: React.MouseEvent, node: ReactFlowNode) => {
    event.preventDefault()
    if (canvasReadOnly) return
    openContextMenuAt(node.id, event.clientX, event.clientY)
  }

  const contextMenuRequest = useGraphViewStore((s) => s.contextMenuRequest)
  useEffect(() => {
    if (!contextMenuRequest) return
    useGraphViewStore.getState().closeContextMenu()
    if (canvasReadOnly) return
    openContextMenuAt(contextMenuRequest.nodeId, contextMenuRequest.x, contextMenuRequest.y)
  }, [contextMenuRequest, openContextMenuAt, canvasReadOnly])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null)
        setPaneMenu(null)
        setDropChoiceMenu(null)
        setOutcomeRequest(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    const handleDown = (e: MouseEvent | PointerEvent) => {
      // Liste de « Relier à… » d'une fenêtre du canvas, rendue à part dans `body`.
      if (e.target instanceof window.Element && e.target.closest('[role="listbox"]')) return
      if (ref.current && !ref.current.contains(e.target as globalThis.Node)) {
        setMenu(null)
        setPaneMenu(null)
        setDropChoiceMenu(null)
        setOutcomeRequest(null)
      }
    }
    document.addEventListener('mousedown', handleDown)
    document.addEventListener('pointerdown', handleDown)
    return () => {
      document.removeEventListener('mousedown', handleDown)
      document.removeEventListener('pointerdown', handleDown)
    }
  }, [])

  const onPaneContextMenu = (event: React.MouseEvent) => {
    event.preventDefault()
    if (canvasReadOnly) return
    openPaneContextMenuAt(event.clientX, event.clientY)
  }

  const onPaneClick = () => {
    if (suppressNextPaneClickRef.current) {
      suppressNextPaneClickRef.current = false
      return
    }
    onPaneClickBase()
    setSelectedEdgeId(null)
    setMenu(null)
    setPaneMenu(null)
  }

  const onNodeDragStartWrapped: typeof onNodeDragStart = (e, node) => {
    longPress.cancelForViewportInteraction()
    onNodeDragStart(e, node)
  }

  // Cartes : le problème d'une barre de test se lit sur la carte de sa réponse.
  const shownErrors = useMemo(() => {
    if (!textCards || !validationErrors.some((err) => err.node_id && isTestBarId(err.node_id))) return validationErrors
    // Lus à la validation, pas suivis : une dépendance aux nœuds referait toutes les cartes à chaque frappe.
    const { nodes: validatedNodes } = useGraphStore.getState()
    return validationErrors.map((err) =>
      err.node_id ? { ...err, node_id: cardIdOf(err.node_id, validatedNodes) } : err
    )
  }, [textCards, validationErrors])

  // Dériver nodes du store avec enrichissement (validation, highlight, sélection)
  const enrichedCacheRef = useRef<ReuseCache<ReactFlowNode, ReactFlowNode>>(new WeakMap())
  const nodes = useMemo(() => {
    const canvasNodes = visibleStoreNodes
    const enrich = (node: (typeof canvasNodes)[number]) => {
      const nodeErrors = shownErrors.filter((err) => err.node_id === node.id)
      const errors = nodeErrors.filter((err) => err.severity === 'error')
      const warnings = nodeErrors.filter((err) => err.severity === 'warning')
      const highlightKind = getValidationHighlightKind(nodeErrors.map((e) => e.type))
      const hasStructuralHighlight = highlightKind === 'structural'
      const hasContentCompletenessHighlight = highlightKind === 'content'
      const hasLoreHighlight = highlightKind === 'lore'
      const isHighlighted = highlightedNodeIds.includes(node.id)
      const isInCycle = highlightedCycleNodes.includes(node.id)
      const cycleOverlay =
        isInCycle &&
        !hasStructuralHighlight &&
        !hasContentCompletenessHighlight &&
        !hasLoreHighlight
      return {
        ...node,
        selected: selectedNodeIds.includes(node.id),
        style: {
          ...node.style,
          ...(cycleOverlay && {
            border: `3px solid ${redesignState.cycleBorder}`,
            backgroundColor: redesignState.cycleTint,
          }),
          ...(hasStructuralHighlight && {
            border: `2px solid ${theme.state.error.border}`,
            boxShadow: `0 0 0 1px ${theme.state.error.border}`,
          }),
          ...(hasContentCompletenessHighlight && {
            border: `2px solid ${theme.state.warning.border}`,
            boxShadow: `0 0 0 1px ${theme.state.warning.border}`,
          }),
          ...(hasLoreHighlight && {
            border: `2px solid ${theme.state.lore.border}`,
            boxShadow: `0 0 0 1px ${theme.state.lore.border}`,
          }),
        },
        data: {
          ...node.data,
          validationErrors: errors,
          validationWarnings: warnings,
          isHighlighted,
          incomingEdgeColor: incomingEdgeColorByTarget.get(node.id),
        },
      }
    }
    if (!textCards) return canvasNodes.map(enrich)
    // Seul l'en-tête d'une carte la glisse : un glisser dans le texte ou les réponses ne la
    // déplace pas (et ne fait pas défiler le canvas, React Flow posant `nopan` sur le nœud).
    const enrichCard = (
      node: (typeof canvasNodes)[number],
      incomingOutcomes: TestOutcomeHandle[] | undefined,
      absentTargets: string[]
    ) => {
      const enriched = enrich(node)
      if (node.type !== 'dialogueNode') return enriched
      return {
        ...enriched,
        // Porte l'anneau de focus de la carte (story 18.9, `index.css`).
        className: TEXT_CARD_NODE_CLASS,
        dragHandle: `.${TEXT_CARD_DRAG_HANDLE_CLASS}`,
        data: { ...enriched.data, incomingOutcomes, absentTargets },
      }
    }
    // Cartes (20.2) : une sélection ou un déplacement ne reconstruit que les nœuds touchés,
    // les autres cartes ne se redessinent pas.
    return canvasNodes.map((node) => {
      const incomingOutcomes = cardGraph.incomingOutcomes.get(node.id)
      const absentTargets = absentOutcomeTargets(node, cardGraph.nodeIds)
      return reuseUnchanged(
        enrichedCacheRef.current,
        node,
        [
          selectedNodeIds.includes(node.id),
          highlightedNodeIds.includes(node.id),
          highlightedCycleNodes.includes(node.id),
          shownErrors,
          incomingEdgeColorByTarget.get(node.id),
          incomingOutcomes?.join(),
          absentTargets.join(),
        ],
        () => enrichCard(node, incomingOutcomes, absentTargets)
      )
    })
  }, [textCards, visibleStoreNodes, selectedNodeIds, shownErrors, highlightedNodeIds, highlightedCycleNodes, incomingEdgeColorByTarget, cardGraph.incomingOutcomes, cardGraph.nodeIds])

  // Cartes (20.2) : positions du glisser en cours, posées par-dessus les nœuds déjà dérivés.
  // Seuls les nœuds déplacés changent d'identité, donc seules leurs cartes se redessinent.
  const dragPositions = useGraphViewStore((s) => s.dragPositions)
  const positionedNodes = useMemo(
    () =>
      dragPositions
        ? nodes.map((node) =>
            dragPositions[node.id] ? { ...node, position: dragPositions[node.id] } : node
          )
        : nodes,
    [nodes, dragPositions]
  )
  // Palier « situer » (board `Paliers`) : un cadre par paquet de répliques jamais atteintes,
  // calculé dans le document, sans redisposition. Dessous les cartes, rien ne s'y clique.
  const unreachedGroups = useMemo(
    () => (textCards && zoomTier === 'situate' ? findUnreachedGroups(documentNodes) : []),
    [textCards, zoomTier, documentNodes]
  )
  const shownNodes = useMemo(() => {
    if (!textCards || zoomTier !== 'situate' || unreachedGroups.length === 0) return positionedNodes
    const frames = unreachedFrameNodes(unreachedGroups, positionedNodes)
    return frames.length > 0 ? [...frames, ...positionedNodes] : positionedNodes
  }, [textCards, zoomTier, unreachedGroups, positionedNodes])
  const onCanvasNodesChange = useCallback(
    (changes: NodeChange[]) =>
      onNodesChange(changes.filter((change) => !('id' in change && isUnreachedFrameId(change.id)))),
    [onNodesChange]
  )

  // Dériver edges du store — Story 2.9 FR30, ADR-008
  const brokenEdgeTargets = useMemo(
    () =>
      new Set(
        validationErrors
          .filter((err) => err.type === 'broken_reference' && err.target)
          .map((err) => err.target!)
      ),
    [validationErrors]
  )
  const restingEdges = useMemo(
    () =>
      visibleStoreEdges
        .filter((edge) => !(edge.sourceHandle && /^choice-\d+$/.test(edge.sourceHandle)))
        .map((edge) => toRestingCanvasEdge(edge, brokenEdgeTargets.has(edge.target))),
    [visibleStoreEdges, brokenEdgeTargets]
  )
  // Clé de contenu : écrire dans une carte ne refait pas les bouts de lien, sauf s'ils la nomment.
  const gutterKey = useMemo(
    () =>
      textCards
        ? JSON.stringify(gutterEnds(visibleStoreNodes, visibleStoreEdges, cardGraph.farEdgeIds, textCardLabel))
        : '[]',
    [textCards, visibleStoreNodes, visibleStoreEdges, cardGraph.farEdgeIds]
  )
  const gutterEndById = useMemo(
    () => new Map(JSON.parse(gutterKey) as Array<[string, GutterEnd]>),
    [gutterKey]
  )
  // Écran 2e : le chemin sortant du nœud sélectionné passe à l'accent. Les cartes dessinent
  // leurs liens sans étiquette : la réponse est écrite en entier sur la carte.
  const neutralOutcomes = textCards && zoomTier === 'situate'
  const canvasEdges = useMemo(
    () =>
      textCards
        ? toGutterEdges(toTextCardEdges(restingEdges, { neutralOutcomes }), gutterEndById)
        : restingEdges,
    [textCards, restingEdges, neutralOutcomes, gutterEndById]
  )
  // Un fil ou des cartes, jamais les deux : les mêmes touches retirent l'un ou les autres.
  const cardsSelected = selectedNodeIds.length > 0
  useEffect(() => {
    if (cardsSelected) setSelectedEdgeId(null)
  }, [cardsSelected])
  const edgesUnlinkable = textCards && !hidden && !canvasReadOnly && !sceneReadOnly
  const activeEdgeId = edgesUnlinkable ? selectedEdgeId : null
  const edges = useMemo(
    () => markSelectedEdge(highlightSelectedOutgoingEdges(canvasEdges, selectedNodeId, brokenEdgeTargets), activeEdgeId),
    [canvasEdges, selectedNodeId, brokenEdgeTargets, activeEdgeId]
  )
  const onEdgeClick = (_event: unknown, edge: Edge) => {
    if (!edgesUnlinkable) return
    useGraphStore.getState().clearSelection()
    setSelectedEdgeId(edge.id)
  }
  const unlinkSelectedEdge = () => {
    const edge = canvasEdges.find(({ id }) => id === activeEdgeId)
    const link = edge && responseLinkOfEdge(edge, useGraphStore.getState().nodes)
    setSelectedEdgeId(null)
    if (link) unlinkResponse(link)
  }
  const edgeShortcut = { enabled: activeEdgeId !== null, handler: unlinkSelectedEdge }
  useKeyboardShortcuts([
    { ...edgeShortcut, key: 'delete', description: 'Délier le fil sélectionné' },
    { ...edgeShortcut, key: 'backspace', description: 'Délier le fil sélectionné' },
    { ...edgeShortcut, key: 'escape', description: 'Désélectionner le fil', handler: () => setSelectedEdgeId(null) },
  ])

  const nodeTypes: NodeTypes = useMemo(
    () => ({
      dialogueNode: textCards ? TextCardNode : DialogueNode,
      testNode: TestNode,
      endNode: EndNode,
      ...(textCards ? { [UNREACHED_FRAME_NODE_TYPE]: UnreachedFrameNode } : {}),
    }),
    [textCards]
  )
  const edgeTypes = useMemo(
    () => ({ smoothstep: StableLabelSmoothStepEdge, [GUTTER_EDGE_TYPE]: GutterEdge }),
    []
  )
  const defaultEdgeOptions = useMemo(
    () => ({
      type: 'smoothstep' as const,
      animated: false,
      style: { stroke: EDGE_NEUTRAL_COLOR, strokeWidth: EDGE_STROKE_WIDTH },
    }),
    []
  )
  const reactFlowStyle = useMemo(() => ({ backgroundColor: redesignSurface.canvas }), [])
  const minimapStyle = useMemo(
    () =>
      ({
        backgroundColor: redesignSurface.canvas,
        border: `1px solid ${theme.border.primary}`,
        width: minimapSize.width,
        height: minimapSize.height,
      }) as const,
    [minimapSize.height, minimapSize.width]
  )

  /**
   * Carte focalisée au clavier (story 18.9), avant React Flow, qui ferait d'ENTRÉE et d'ESPACE une
   * bascule de sélection et d'ÉCHAP une désélection suivie d'une perte du focus. ENTRÉE ou ESPACE :
   * la carte seule sélectionnée, sa réplique ouverte (invité : sélection seule). ÉCHAP : désélection,
   * le focus reste sur la carte. TAB et MAJ+TAB (lot B) : carte voisine dans l'ordre du flux, puis
   * sortie vers la page. Recevoir le focus ne change rien (WCAG 3.2.1).
   */
  const onCardKeyDownCapture = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'Escape' && event.key !== 'Tab') return
    if (event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    if (event.shiftKey && event.key !== 'Tab') return
    const wrapper = event.target as HTMLElement
    if (!wrapper.classList?.contains(TEXT_CARD_NODE_CLASS)) return
    const nodeId = wrapper.getAttribute('data-id')
    if (!nodeId) return
    if (event.key === 'Tab') {
      if (moveFocusFromCard(nodeId, event.shiftKey)) {
        event.preventDefault()
        event.stopPropagation()
      }
      return
    }
    if (event.key === 'Escape') {
      // Rien de sélectionné : ÉCHAP reste aux gestionnaires globaux (popover, tiroir).
      if (useGraphStore.getState().selectedNodeIds.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      useGraphStore.getState().clearSelection()
      return
    }
    // Carte focalisée par un clic : ESPACE reste la touche de panoramique de React Flow.
    if (event.key === ' ' && !hasKeyboardFocus(wrapper)) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat) return
    enterTextCard(nodeId, !sceneReadOnly && !canvasReadOnly)
  }

  /**
   * Entrée dans le bloc des cartes (lot B) : un focus clavier venu d'hors du bloc va à la carte
   * d'entrée (dernière focalisée, sinon sélectionnée, sinon ouverture ou dernière du flux), amenée
   * en vue si besoin. Un clic ne redirige jamais ; un champ focalisé par programme non plus. Venu
   * de nulle part (`relatedTarget` nul : le focus était sur le document, après une carte démontée
   * par un déplacement de la vue, ou dans le navigateur) compte comme une entrée en avançant.
   */
  const onCardFocusCapture = (event: ReactFocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    if (!target.classList?.contains(TEXT_CARD_NODE_CLASS)) return
    const nodeId = target.getAttribute('data-id')
    if (!nodeId) return
    const from = event.relatedTarget as HTMLElement | null
    const entering = !isInCardBlock(from) && !isPlacingCardFocus() && lastInteractionWasKeyboard()
    if (entering) {
      const entry = entryCardId(lastFocusedCardRef.current, from !== null && !precedesCardBlock(from))
      if (entry !== null && entry !== nodeId) {
        lastFocusedCardRef.current = entry
        focusCardInFlow(entry)
        return
      }
      bringCardIntoView(nodeId)
    }
    lastFocusedCardRef.current = nodeId
  }

  const onMove = (event: unknown, newViewport: Viewport) => {
    setViewport(newViewport)
    if (textCards) zoomTierHandlers.onGestureMove(event)
  }

  return (
    <div
      ref={ref}
      style={{ width: '100%', height: '100%', position: 'relative' }}
      onKeyDownCapture={textCards && !hidden ? onCardKeyDownCapture : undefined}
      onFocusCapture={textCards && !hidden ? onCardFocusCapture : undefined}
    >
      <GraphCanvasInner hidden={hidden} />
      {textCards && <TextCardCanvasEffects gestureRef={zoomTierHandlers.gestureRef} />}
      <TextCardCanvasHiddenContext.Provider value={hidden}>
      <TextCardCanvasReadOnlyContext.Provider value={canvasReadOnly}>
      <TextCardAmbianceProvider enabled={textCards}>
      <ReactFlow
        nodes={shownNodes}
        edges={edges}
        fitView={false}
        defaultViewport={DEFAULT_VIEWPORT}
        connectionRadius={48}
        // minZoom, maxZoom et panActivationKeyCode proviennent de ce spread.
        {...GRAPH_VIEWPORT_INTERACTION_OPTIONS}
        onlyRenderVisibleElements={true}
        onMove={onMove}
        onMoveEnd={textCards ? zoomTierHandlers.onGestureEnd : undefined}
        onMoveStart={() => {
          longPress.cancelForViewportInteraction()
        }}
        onPointerDownCapture={longPress.onPointerDownCapture}
        onPointerMoveCapture={longPress.onPointerMoveCapture}
        onPointerUpCapture={longPress.onPointerUpCapture}
        onPointerCancelCapture={longPress.onPointerCancelCapture}
        onInit={(instance) => {
          reactFlowInstanceRef.current = instance
          useGraphViewStore.getState().registerReactFlowInstance(instance)
        }}
        onNodesChange={onCanvasNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        isValidConnection={isValidConnection}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onPaneClick={onPaneClick}
        onEdgeClick={onEdgeClick}
        onNodeDragStart={onNodeDragStartWrapped}
        onNodeDragStop={onNodeDragStop}
        // À 0, React Flow lance le « drag » au mousedown : un simple clic poussait un snapshot.
        nodeDragThreshold={NODE_DRAG_THRESHOLD_PX}
        nodesDraggable={!canvasLocked}
        nodesConnectable={!canvasLocked}
        elementsSelectable
        // En scène, TAB ne va que de carte en carte (story 18.9, lot B) ; un lien reste cliquable.
        edgesFocusable={!textCards}
        multiSelectionKeyCode="Shift"
        // Masqué, le RETOUR ARRIÈRE de React Flow supprimerait la sélection sans qu'on la voie.
        deleteKeyCode={hidden || canvasReadOnly ? null : undefined}
        selectionOnDrag={!canvasLocked}
        autoPanOnNodeDrag={!canvasLocked}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        snapToGrid
        snapGrid={SNAP_GRID}
        defaultEdgeOptions={defaultEdgeOptions}
        style={reactFlowStyle}
      >
        <Background color={redesignHairline.grid} gap={22} size={1} />
        {textCards ? (
          <SceneCanvasChrome
            zoom={viewport.zoom}
            tierLabel={ZOOM_TIER_LABELS[zoomTier]}
            narrow={isNarrowCanvas}
            replyCount={documentReplyCount}
            onZoomOut={() => reactFlowInstanceRef.current?.zoomOut()}
            onZoomIn={() => reactFlowInstanceRef.current?.zoomIn()}
            onFit={() => reactFlowInstanceRef.current?.fitView({ padding: 0.2, duration: 220 })}
          />
        ) : (
          <>
            {/* Écran 2e : « − 72 % + AJUSTER » sur une seule barrette, au lieu de la
                pile de quatre pastilles de React Flow doublée d'un badge de zoom.
                Mêmes actions, un seul objet à l'écran. En canvas étroit la barrette
                garde son compteur mais perd ses boutons : 28 px n'est pas une cible
                tactile (FR119), et le pincement fait le travail — y compris pour la vue
                d'ensemble que donnerait « CARTE ». */}
            <div
                data-testid="graph-zoom-bar"
                data-export-exclude
                aria-label="Zoom"
                style={{
                  position: 'absolute',
                  bottom: 12,
                  left: 12,
                  zIndex: 5,
                  display: 'flex',
                  alignItems: 'center',
                  height: 30,
                  borderRadius: redesignRadius.control,
                  border: `1px solid ${theme.button.default.border}`,
                  backgroundColor: theme.background.primary,
                  overflow: 'hidden',
                }}
              >
                {!isNarrowCanvas && (
                  <button
                    type="button"
                    aria-label="Dézoomer"
                    onClick={() => reactFlowInstanceRef.current?.zoomOut()}
                    style={graphZoomBarButtonStyle}
                  >
                    −
                  </button>
                )}
                <span
                  data-testid="graph-zoom-level"
                  style={{
                    fontFamily: redesignFont.mono,
                    fontSize: '10.5px',
                    letterSpacing: '0.06em',
                    color: redesignText.secondary,
                    padding: '0 6px',
                    minWidth: 44,
                    textAlign: 'center',
                  }}
                >
                  {Math.round(viewport.zoom * 100)} %
                </span>
                {!isNarrowCanvas && (
                  <>
                    <button
                      type="button"
                      aria-label="Zoomer"
                      onClick={() => reactFlowInstanceRef.current?.zoomIn()}
                      style={graphZoomBarButtonStyle}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        reactFlowInstanceRef.current?.fitView({ padding: 0.2, duration: 220 })
                      }
                      style={graphZoomBarTextButtonStyle}
                    >
                      Ajuster
                    </button>
                    <button
                      type="button"
                      data-testid="graph-minimap-toggle"
                      aria-pressed={showGraphMinimap}
                      title={showGraphMinimap ? 'Masquer la carte du graphe' : 'Afficher la carte du graphe'}
                      onClick={toggleGraphMinimap}
                      style={{
                        ...graphZoomBarTextButtonStyle,
                        color: showGraphMinimap ? redesignText.strong : redesignText.secondary,
                      }}
                    >
                      Carte
                    </button>
                  </>
                )}
              </div>
            {/* À la demande seulement : la maquette 2e n'a pas de minimap, et affichée
                d'office elle recouvrait le coin bas-droit, où atterrissent les nœuds
                générés, en y captant les clics. */}
            {showGraphMinimap && (
              <MiniMap
                nodeColor={(node) => graphMinimapNodeColor(node.type)}
                nodeBorderRadius={8}
                style={minimapStyle}
                maskColor={redesignSurface.canvasMask}
              />
            )}
          </>
        )}
      </ReactFlow>
      </TextCardAmbianceProvider>
      </TextCardCanvasReadOnlyContext.Provider>
      </TextCardCanvasHiddenContext.Provider>
      {menu && (
        <NodeContextMenu
          {...menu}
          onClose={() => setMenu(null)}
          onGenerateFromTestNode={handleGenerateFromTestNode}
          onRegenerate={
            textCards && !canvasLocked && !sceneReadOnly
              ? (nodeId) => void useWriteSlotStore.getState().regenerate(nodeId)
              : undefined
          }
          onOpenVersions={
            textCards && versionsAllowed ? (nodeId) => useVersionsDrawerStore.getState().open(nodeId) : undefined
          }
          onCompareWith={
            textCards && comparisonAllowed ? (nodeId) => useReplyComparisonStore.getState().openPicker(nodeId) : undefined
          }
        />
      )}
      {paneMenu && (
        <PaneContextMenu
          top={paneMenu.top}
          left={paneMenu.left}
          onCreateNode={() => {
            const node = createEmptyNode(paneMenu.position ?? undefined)
            addNode(node)
            setPaneMenu(null)
            enterCreatedTextCard(node.id)
          }}
          onAutoLayout={() => {
            // Les cartes de la scène gardent la direction choisie dans « Disposer ▾ ».
            const { layout } = useGraphStore.getState()
            applyAutoLayout('dagre', isTextCardsWorkingLayout(layout) ? textCardsDirection(layout) : 'TB')
            setPaneMenu(null)
          }}
          onClose={() => setPaneMenu(null)}
        />
      )}
      <EdgeLabelEditModal
        isOpen={edgeLabelEdit != null}
        initialValue={edgeLabelEdit?.initialText ?? ''}
        onConfirm={handleEdgeLabelConfirm}
        onCancel={() => setEdgeLabelEdit(null)}
      />
      <DropChoiceModal
        isOpen={dropChoiceMenu != null && choiceIndexFromDrop !== undefined}
        onClose={() => setDropChoiceMenu(null)}
        onCreateEmpty={handleDropChoiceCreateEmpty}
        onGenerate={handleDropChoiceGenerate}
        isGenerating={isGenerating}
        link={
          textCards && dropChoiceMenu
            ? responseLinkOfEdge(
                { source: dropChoiceMenu.sourceNodeId, sourceHandle: dropChoiceMenu.sourceHandleId },
                storeNodes
              )
            : null
        }
        generateLabel={
          dropOutcome === undefined
            ? undefined
            : dropOutcomeOpen
              ? `Générer l’issue ${dropOutcomeConfig?.label ?? ''} (IA)…`
              : null
        }
      />
      <OutcomePickerModal
        isOpen={outcomeRequest != null && requestedChoice !== undefined}
        writtenOutcomes={writtenOutcomes}
        onPick={handleOutcomePicked}
        onClose={() => setOutcomeRequest(null)}
      />
      {showContextMenuGenerationLoader && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: redesignBackdrop.a50,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10001,
          }}
          role="status"
          aria-live="polite"
          aria-label="Génération en cours"
        >
          <div
            style={{
              backgroundColor: theme.background.panel,
              borderRadius: 8,
              padding: '1.25rem 1.5rem',
              maxWidth: 360,
              width: '90%',
              boxShadow: `0 4px 20px ${redesignShadow.a30}`,
              border: `1px solid ${theme.border.primary}`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '1rem',
            }}
          >
            <GenerationLoaderContent />
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={edgeIdsToDelete != null && edgeIdsToDelete.length > 0}
        title={
          edgeIdsToDelete?.length === 1 ? 'Supprimer la connexion' : 'Supprimer les connexions'
        }
        message={
          edgeIdsToDelete?.length === 1
            ? 'Supprimer cette connexion ?'
            : `Supprimer ${edgeIdsToDelete?.length ?? 0} connexions ?`
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={onConfirmDeleteEdges}
        onCancel={onCancelDeleteEdges}
        variant="danger"
      />
    </div>
  )
})

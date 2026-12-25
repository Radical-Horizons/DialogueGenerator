/**
 * Canvas principal du graphe avec ReactFlow.
 * Mode controlled (ADR-007) : nodes et edges proviennent exclusivement du store.
 * Les handlers événementiels sont délégués à useReactFlowHandlers.
 */
import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { redesignHairline, redesignState, redesignSurface } from '../../theme/redesignTokens'
import ReactFlow, {
  Background,
  type Edge,
  type NodeChange,
  type ReactFlowInstance,
  type Node as ReactFlowNode,
  type NodeTypes,
  type Viewport,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { EndNode } from './nodes/EndNode'
import { TextCardNode } from './nodes/TextCardNode'
import { TextCardCanvasHiddenContext, TextCardCanvasReadOnlyContext } from './nodes/textCardCanvasContext'
import { TextCardAmbianceProvider } from './nodes/textCardAmbiance'
import { useScenePhone } from '../scene/shell/useSceneBinderLayout'
import { UnreachedFrameNode } from './nodes/UnreachedFrameNode'
import { TextCardCanvasEffects } from './textCardCanvas'
import { enterTextCard } from './enterTextCard'
import { useCardKeyboard } from './useCardKeyboard'
import { responseLinkOfEdge, unlinkResponse } from '../scene/links/responseLink'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { useVersionsDrawerStore } from '../../store/versionsDrawerStore'
import { useZoomTierMoveHandlers } from '../../hooks/useZoomTierMoveHandlers'
import {
  TEXT_CARD_DRAG_HANDLE_CLASS,
  TEXT_CARD_NODE_CLASS,
  textCardLabel,
  textCardsDirection,
  toTextCardEdges,
} from '../../utils/textCardLayout'
import { isTestBarId } from '../../utils/syncDocLayout'
import {
  absentOutcomeTargets,
  cardIdOf,
  GUTTER_EDGE_TYPE,
  gutterEnds,
  toGutterEdges,
  type GutterEnd,
} from '../../utils/textCardGraph'
import { useTextCardGraph } from '../../hooks/useTextCardGraph'
import { CardLinkEdge } from './edges/CardLinkEdge'
import { GutterEdge } from './edges/GutterEdge'
import { OutcomePickerModal } from './OutcomePickerModal'
import { NodeContextMenu } from './NodeContextMenu'
import { PaneContextMenu } from './PaneContextMenu'
import { DropChoiceModal } from './DropChoiceModal'
import { useChoiceDrop } from './useChoiceDrop'
import { SceneCanvasChrome } from './SceneCanvasChrome'
import { CanvasViewFraming } from './CanvasViewFraming'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useAuthStore } from '../../store/authStore'
import { theme } from '../../theme'
import { applyNodeFilters, applyEdgeFilters } from './graphFilterUtils'
import { useReactFlowHandlers } from '../../hooks/useReactFlowHandlers'
import {
  canvasEdgeStroke,
  EDGE_NEUTRAL_COLOR,
  EDGE_STROKE_WIDTH,
  highlightSelectedOutgoingEdges,
  markSelectedEdge,
  toRestingCanvasEdge,
  type TestOutcomeHandle,
} from '../../utils/graphEdgeBuilders'
import { clampContextMenuToViewport } from '../../utils/contextMenuPlacement'
import {
  useCoarsePointerMatch,
  useGraphContextMenuLongPress,
} from '../../hooks/useGraphContextMenuLongPress'
import { GRAPH_VIEWPORT_INTERACTION_OPTIONS } from './graphViewportInteraction'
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

const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 120, zoom: 1 }

const NODE_TYPES: NodeTypes = {
  dialogueNode: TextCardNode,
  endNode: EndNode,
  [UNREACHED_FRAME_NODE_TYPE]: UnreachedFrameNode,
}
const EDGE_TYPES = { smoothstep: CardLinkEdge, [GUTTER_EDGE_TYPE]: GutterEdge }
const SNAP_GRID: [number, number] = [15, 15]
const NODE_DRAG_THRESHOLD_PX = 2

export interface GraphCanvasProps {
  /** Canvas monté mais masqué (vue Script) : aucune suppression au clavier, ajustement différé. */
  hidden?: boolean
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
      isGenerating: s.isGenerating,
    }))
  )
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const sceneReadOnly = useSceneReadOnly()
  const versionsAllowed = useVersionsDrawerStore((s) => s.drawerAllowed)
  // Au téléphone (story 20.18 lot A, README § 12) : en lecture, comme un invité ; repassé à 768 px
  // ou plus, le graphe redevient éditable sans rechargement.
  const canvasReadOnly = useScenePhone()
  const canvasLocked = isGuest || canvasReadOnly
  const zoomTierHandlers = useZoomTierMoveHandlers()
  const zoomTier = useGraphViewStore((s) => s.zoomTier)
  // Nœuds du document, pas ceux du canvas : répliques comptées sur la carte, jamais atteintes.
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const documentReplyCount = Array.isArray(documentNodes) ? documentNodes.length : 0

  const cardGraph = useTextCardGraph(storeNodes, storeEdges)
  const visibleStoreNodes = useMemo(
    () => applyNodeFilters(cardGraph.nodes, graphFilters),
    [cardGraph.nodes, graphFilters]
  )
  const previousNodeIdsRef = useRef<Set<string> | null>(null)
  const visibleStoreNodeIds = useMemo(() => {
    const ids = new Set(visibleStoreNodes.map((n) => n.id))
    // Mêmes nœuds visibles, mêmes liens visibles (20.2).
    previousNodeIdsRef.current = sameSetOr(previousNodeIdsRef.current, ids)
    return previousNodeIdsRef.current
  }, [visibleStoreNodes])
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
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT)
  const ref = useRef<HTMLDivElement>(null)
  const [isNarrowCanvas, setIsNarrowCanvas] = useState(false)
  const suppressNextPaneClickRef = useRef(false)
  const coarsePointer = useCoarsePointerMatch()

  const fitViewRequestedAfterDimensionsRef = useRef(false)
  /** Fil des cartes choisi d'un clic, que Suppr ou Retour arrière délie. */
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  useEffect(() => {
    fitViewRequestedAfterDimensionsRef.current = false
    setSelectedEdgeId(null)
  }, [documentId])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    useGraphViewStore.getState().registerCanvasElement(el)
    const measure = () => setIsNarrowCanvas(el.clientWidth < GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => {
      ro.disconnect()
      useGraphViewStore.getState().registerCanvasElement(null)
    }
  }, [])

  const { onChoiceDropOnPane, onOutcomeNeeded, closeChoiceDrop, dropDialog, outcomeDialog } = useChoiceDrop(storeNodes)

  const getFlowPosition = useCallback((event: MouseEvent | TouchEvent) => {
    const clientX = 'changedTouches' in event ? event.changedTouches[0].clientX : event.clientX
    const clientY = 'changedTouches' in event ? event.changedTouches[0].clientY : event.clientY
    return reactFlowInstanceRef.current?.screenToFlowPosition({ x: clientX, y: clientY }) ?? { x: 0, y: 0 }
  }, [])

  const {
    onNodesChange,
    onNodeClick,
    onNodeDoubleClick,
    onPaneClick: onPaneClickBase,
    onConnect,
    onConnectStart,
    onConnectEnd,
    isValidConnection,
    onNodeDragStart,
    onNodeDragStop,
  } = useReactFlowHandlers(fitViewRequestedAfterDimensionsRef, {
    getFlowPosition,
    onChoiceDropOnPane,
    onOutcomeNeeded,
    flowContainerRef: ref,
  })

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
        closeChoiceDrop()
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
        closeChoiceDrop()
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

  // Le problème d'une barre de test se lit sur la carte de sa réponse.
  const shownErrors = useMemo(() => {
    if (!validationErrors.some((err) => err.node_id && isTestBarId(err.node_id))) return validationErrors
    // Lus à la validation, pas suivis : une dépendance aux nœuds referait toutes les cartes à chaque frappe.
    const { nodes: validatedNodes } = useGraphStore.getState()
    return validationErrors.map((err) =>
      err.node_id ? { ...err, node_id: cardIdOf(err.node_id, validatedNodes) } : err
    )
  }, [validationErrors])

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
    // Une sélection ou un déplacement ne reconstruit que les nœuds touchés, les
    // autres cartes ne se redessinent pas (20.2).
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
  }, [visibleStoreNodes, selectedNodeIds, shownErrors, highlightedNodeIds, highlightedCycleNodes, incomingEdgeColorByTarget, cardGraph.incomingOutcomes, cardGraph.nodeIds])

  // Positions du glisser en cours, posées par-dessus les nœuds déjà dérivés : seuls les nœuds
  // déplacés changent d'identité, donc seules leurs cartes se redessinent (20.2).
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
    () => (zoomTier === 'situate' ? findUnreachedGroups(documentNodes) : []),
    [zoomTier, documentNodes]
  )
  const shownNodes = useMemo(() => {
    if (unreachedGroups.length === 0) return positionedNodes
    const frames = unreachedFrameNodes(unreachedGroups, positionedNodes)
    return frames.length > 0 ? [...frames, ...positionedNodes] : positionedNodes
  }, [unreachedGroups, positionedNodes])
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
    () => JSON.stringify(gutterEnds(visibleStoreNodes, visibleStoreEdges, cardGraph.farEdgeIds, textCardLabel)),
    [visibleStoreNodes, visibleStoreEdges, cardGraph.farEdgeIds]
  )
  const gutterEndById = useMemo(
    () => new Map(JSON.parse(gutterKey) as Array<[string, GutterEnd]>),
    [gutterKey]
  )
  // Écran 2e : le chemin sortant du nœud sélectionné passe à l'accent. Les liens n'ont
  // pas d'étiquette : la réponse est écrite en entier sur la carte.
  const neutralOutcomes = zoomTier === 'situate'
  const canvasEdges = useMemo(
    () => toGutterEdges(toTextCardEdges(restingEdges, { neutralOutcomes }), gutterEndById),
    [restingEdges, neutralOutcomes, gutterEndById]
  )
  // Un fil ou des cartes, jamais les deux : les mêmes touches retirent l'un ou les autres.
  const cardsSelected = selectedNodeIds.length > 0
  useEffect(() => {
    if (cardsSelected) setSelectedEdgeId(null)
  }, [cardsSelected])
  const edgesUnlinkable = !hidden && !canvasReadOnly && !sceneReadOnly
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

  const defaultEdgeOptions = useMemo(
    () => ({
      type: 'smoothstep' as const,
      animated: false,
      style: { stroke: EDGE_NEUTRAL_COLOR, strokeWidth: EDGE_STROKE_WIDTH },
    }),
    []
  )
  const reactFlowStyle = useMemo(() => ({ backgroundColor: redesignSurface.canvas }), [])

  const cardKeyboard = useCardKeyboard(!sceneReadOnly && !canvasReadOnly)

  const onMove = (event: unknown, newViewport: Viewport) => {
    setViewport(newViewport)
    zoomTierHandlers.onGestureMove(event)
  }

  return (
    <div
      ref={ref}
      style={{ width: '100%', height: '100%', position: 'relative' }}
      {...(hidden ? undefined : cardKeyboard)}
    >
      <CanvasViewFraming hidden={hidden} />
      <TextCardCanvasEffects gestureRef={zoomTierHandlers.gestureRef} />
      <TextCardCanvasHiddenContext.Provider value={hidden}>
      <TextCardCanvasReadOnlyContext.Provider value={canvasReadOnly}>
      <TextCardAmbianceProvider>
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
        onMoveEnd={zoomTierHandlers.onGestureEnd}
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
        // Pas d'`onEdgesChange` : React Flow n'y propose que les liens d'une carte supprimée, qui
        // partent avec elle. Un fil sélectionné se délie par ses propres touches.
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
        // TAB ne va que de carte en carte (story 18.9, lot B) ; un lien reste cliquable.
        edgesFocusable={false}
        multiSelectionKeyCode="Shift"
        // Masqué, le RETOUR ARRIÈRE de React Flow supprimerait la sélection sans qu'on la voie.
        deleteKeyCode={hidden || canvasReadOnly ? null : undefined}
        selectionOnDrag={!canvasLocked}
        autoPanOnNodeDrag={!canvasLocked}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        snapToGrid
        snapGrid={SNAP_GRID}
        defaultEdgeOptions={defaultEdgeOptions}
        style={reactFlowStyle}
      >
        <Background color={redesignHairline.grid} gap={22} size={1} />
        <SceneCanvasChrome
          zoom={viewport.zoom}
          tierLabel={ZOOM_TIER_LABELS[zoomTier]}
          narrow={isNarrowCanvas}
          replyCount={documentReplyCount}
          onZoomOut={() => reactFlowInstanceRef.current?.zoomOut()}
          onZoomIn={() => reactFlowInstanceRef.current?.zoomIn()}
          onFit={() => reactFlowInstanceRef.current?.fitView({ padding: 0.2, duration: 220 })}
        />
      </ReactFlow>
      </TextCardAmbianceProvider>
      </TextCardCanvasReadOnlyContext.Provider>
      </TextCardCanvasHiddenContext.Provider>
      {menu && (
        <NodeContextMenu
          {...menu}
          onClose={() => setMenu(null)}
          onRegenerate={
            !canvasLocked && !sceneReadOnly
              ? (nodeId) => void useWriteSlotStore.getState().regenerate(nodeId)
              : undefined
          }
          onOpenVersions={
            versionsAllowed ? (nodeId) => useVersionsDrawerStore.getState().open(nodeId) : undefined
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
            enterTextCard(node.id, true)
          }}
          onAutoLayout={() => {
            // Les cartes gardent la direction choisie dans « Disposer ▾ ».
            applyAutoLayout(textCardsDirection(useGraphStore.getState().layout))
            setPaneMenu(null)
          }}
          onClose={() => setPaneMenu(null)}
        />
      )}
      <DropChoiceModal {...dropDialog} isGenerating={isGenerating} />
      <OutcomePickerModal {...outcomeDialog} />
    </div>
  )
})

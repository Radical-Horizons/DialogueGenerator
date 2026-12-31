/**
 * Canvas principal du graphe avec ReactFlow.
 * Mode controlled (ADR-007) : nodes et edges proviennent exclusivement du store.
 * Il assemble ses hooks : ce qui se dessine (`useCanvasCards`, `useCanvasEdges`), les gestes
 * (`useReactFlowHandlers`, `useChoiceDrop`, `useCanvasMenus`), le clavier (`useCardKeyboard`).
 */
import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import { useShallow } from 'zustand/react/shallow'
import ReactFlow, {
  Background,
  type NodeChange,
  type NodeTypes,
  type ReactFlowInstance,
  type Viewport,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { useReactFlowHandlers } from '../../hooks/useReactFlowHandlers'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useTextCardGraph } from '../../hooks/useTextCardGraph'
import { useZoomTierMoveHandlers } from '../../hooks/useZoomTierMoveHandlers'
import { useAuthStore } from '../../store/authStore'
import { useDrawerStore } from '../../store/drawerStore'
import { useReplyComparisonStore } from '../../store/replyComparisonStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { redesignHairline, redesignSurface } from '../../theme/redesignTokens'
import { GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX } from '../../theme/responsiveChrome'
import { EDGE_NEUTRAL_COLOR, EDGE_STROKE_WIDTH } from '../../utils/graphEdgeBuilders'
import { frameWholeGraph } from '../../utils/frameWholeGraph'
import { sameSetOr } from '../../utils/reuseUnchanged'
import { GUTTER_EDGE_TYPE } from '../../utils/textCardGraph'
import { CARD_KEYS_HELP_ID, textCardsDirection } from '../../utils/textCardLayout'
import { isUnreachedFrameId, UNREACHED_FRAME_NODE_TYPE } from '../../utils/unreachedGroups'
import { ZOOM_TIER_LABELS } from '../../utils/zoomTiers'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { DetachWarning } from '../scene/slot/DetachWarning'
import { CanvasViewFraming } from './CanvasViewFraming'
import { DropChoiceModal } from './DropChoiceModal'
import { CardLinkEdge } from './edges/CardLinkEdge'
import { GutterEdge } from './edges/GutterEdge'
import { enterTextCard } from './enterTextCard'
import { applyEdgeFilters, applyNodeFilters } from './graphFilterUtils'
import { GRAPH_VIEWPORT_INTERACTION_OPTIONS } from './graphViewportInteraction'
import { NodeContextMenu } from './NodeContextMenu'
import { EndNode } from './nodes/EndNode'
import { TextCardAmbianceProvider } from './nodes/textCardAmbiance'
import { TextCardCanvasHiddenContext, TextCardCanvasReadOnlyContext } from './nodes/textCardCanvasContext'
import { TextCardNode } from './nodes/TextCardNode'
import { UnreachedFrameNode } from './nodes/UnreachedFrameNode'
import { OutcomePickerModal } from './OutcomePickerModal'
import { PaneContextMenu } from './PaneContextMenu'
import { SceneCanvasChrome } from './SceneCanvasChrome'
import { TextCardCanvasEffects } from './textCardCanvas'
import { useCanvasCards } from './useCanvasCards'
import { useCanvasEdges } from './useCanvasEdges'
import { useCanvasMenus } from './useCanvasMenus'
import { useCardKeyboard } from './useCardKeyboard'
import { useChoiceDrop } from './useChoiceDrop'
import { useDismissOutside } from './useDismissOutside'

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
      documentId: s.documentId,
      createEmptyNode: s.createEmptyNode,
      addNode: s.addNode,
      applyAutoLayout: s.applyAutoLayout,
      isGenerating: s.isGenerating,
    }))
  )
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const sceneReadOnly = useSceneReadOnly()
  const versionsAllowed = useDrawerStore((s) => s.allowed.versions)
  const comparisonAllowed = useReplyComparisonStore((s) => s.allowed)
  // Sans menu ni lasso : l'invité, et le téléphone (story 20.18 lot A, README § 12), où le graphe
  // redevient éditable sans rechargement à 768 px ou plus. Un compte en lecture seule garde le menu
  // d'une carte (Versions, Comparer, Voir le prompt) et la sélection.
  const phone = useScenePhone()
  const canvasReadOnly = isGuest || phone
  const canWrite = !sceneReadOnly && !phone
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
  const nodes = useCanvasCards(cardGraph, visibleStoreNodes, visibleStoreEdges, documentNodes)
  const { edges, onEdgeClick, deselectEdge } = useCanvasEdges(
    visibleStoreNodes,
    visibleStoreEdges,
    cardGraph.farEdgeIds,
    canWrite && !hidden
  )

  const reactFlowInstanceRef = useRef<ReactFlowInstance | null>(null)
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT)
  const ref = useRef<HTMLDivElement>(null)
  const [isNarrowCanvas, setIsNarrowCanvas] = useState(false)

  const fitViewRequestedAfterDimensionsRef = useRef(false)
  useEffect(() => {
    fitViewRequestedAfterDimensionsRef.current = false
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

  const { nodeMenu, paneMenu, closeMenus, longPress, consumeLongPressClick, onNodeContextMenu, onPaneContextMenu } =
    useCanvasMenus(reactFlowInstanceRef, canvasReadOnly)
  const dismissFloating = useCallback(() => {
    closeMenus()
    closeChoiceDrop()
  }, [closeMenus, closeChoiceDrop])
  useDismissOutside(ref, dismissFloating)

  const onPaneClick = () => {
    if (consumeLongPressClick()) return
    onPaneClickBase()
    deselectEdge()
    closeMenus()
  }

  const onNodeDragStartWrapped: typeof onNodeDragStart = (e, node) => {
    longPress.cancelForViewportInteraction()
    onNodeDragStart(e, node)
  }

  const onCanvasNodesChange = useCallback(
    (changes: NodeChange[]) =>
      onNodesChange(changes.filter((change) => !('id' in change && isUnreachedFrameId(change.id)))),
    [onNodesChange]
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

  const cardKeyboard = useCardKeyboard(canWrite)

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
      <p id={CARD_KEYS_HELP_ID} hidden>
        {canWrite ? 'ENTRÉE : écrire la réplique' : 'ENTRÉE : sélectionner la carte'}. TAB : carte suivante. MAJ+TAB : carte
        précédente. ÉCHAP : désélectionner. Flèches : déplacer la vue.
      </p>
      <TextCardCanvasEffects gestureRef={zoomTierHandlers.gestureRef} />
      <TextCardCanvasHiddenContext.Provider value={hidden}>
      <TextCardCanvasReadOnlyContext.Provider value={canvasReadOnly}>
      <TextCardAmbianceProvider>
      <ReactFlow
        nodes={nodes}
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
        nodesDraggable={canWrite}
        nodesConnectable={canWrite}
        elementsSelectable
        // TAB ne va que de carte en carte (story 18.9, lot B) ; un lien reste cliquable.
        edgesFocusable={false}
        // Le clavier des cartes est le nôtre (`useCardKeyboard`) : celui de React Flow poussait la
        // carte sélectionnée aux flèches, qui déplacent la vue, et s'annonçait en anglais.
        disableKeyboardA11y
        multiSelectionKeyCode="Shift"
        // Masqué, le RETOUR ARRIÈRE de React Flow supprimerait la sélection sans qu'on la voie.
        deleteKeyCode={hidden || !canWrite ? null : undefined}
        selectionOnDrag={!canvasReadOnly}
        autoPanOnNodeDrag={canWrite}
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
          onFit={() => reactFlowInstanceRef.current && frameWholeGraph(reactFlowInstanceRef.current, ref.current, 200)}
        />
      </ReactFlow>
      </TextCardAmbianceProvider>
      </TextCardCanvasReadOnlyContext.Provider>
      </TextCardCanvasHiddenContext.Provider>
      {nodeMenu && (
        <NodeContextMenu
          {...nodeMenu}
          onClose={closeMenus}
          onRegenerate={
            canWrite
              ? (nodeId) => void useWriteSlotStore.getState().regenerate(nodeId)
              : undefined
          }
          onOpenVersions={
            versionsAllowed
              ? (nodeId) => useDrawerStore.getState().openDrawer({ kind: 'versions', nodeId })
              : undefined
          }
          onCompareWith={
            comparisonAllowed
              ? (nodeId) => useReplyComparisonStore.getState().openPicker(nodeId)
              : undefined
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
            closeMenus()
            enterTextCard(node.id, true)
          }}
          onAutoLayout={() => {
            // Les cartes gardent la direction choisie dans « Disposer ▾ ».
            applyAutoLayout(textCardsDirection(useGraphStore.getState().layout))
            closeMenus()
          }}
          onClose={closeMenus}
        />
      )}
      <DropChoiceModal {...dropDialog} isGenerating={isGenerating} />
      <OutcomePickerModal {...outcomeDialog} />
      <DetachWarning />
    </div>
  )
})

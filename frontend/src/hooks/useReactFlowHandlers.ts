/**
 * Handlers ReactFlow : drag, selection, edges, connexions, context menu edges.
 * Extrait de GraphCanvas pour isoler la logique événementielle du rendu JSX.
 */
import { useState, useRef, useCallback, useEffect, type RefObject } from 'react'
import type { Connection, Edge, Node, NodeChange, EdgeChange } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { getChoiceIndexFromSourceHandle, parseChoicePort } from '../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, type SlotChoice } from '../utils/graphChoiceLabels'
import { isConnectionAllowed } from '../utils/graphConnectionRules'
import { useGraphViewStore } from '../store/graphViewStore'
import { isTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { collectOutgoingDescendantIds } from '../utils/collectOutgoingDescendantIds'
import { resolveReactFlowNodeIdUnderPointer } from '../utils/resolveReactFlowNodeIdUnderPointer'
import { findFarEdgeIds, projectTextCardGraph } from '../utils/textCardGraph'
import { removeNodesWithUndoToast } from './useNodeRemovalToast'

type DragGroupMode = 'multi' | 'with-children' | null

export interface EdgeLabelEditState {
  edgeId: string
  sourceId: string
  choiceIndex: number
  initialText: string
}

export interface PendingChoiceConnection {
  sourceNodeId: string
  sourceHandleId: string
}

export interface UseReactFlowHandlersOptions {
  getFlowPosition: (event: MouseEvent | TouchEvent) => { x: number; y: number }
  onChoiceDropOnPane: (position: { x: number; y: number }, pending: PendingChoiceConnection) => void
  /** Cartes : lien tiré du port d'une réponse testée entière vers une carte, il manque l'issue. */
  onOutcomeNeeded?: (pending: { sourceNodeId: string; choiceIndex: number }, targetNodeId: string) => void
  /** Wrapper du graphe : pour rattacher un choix lâché sur le corps d'un nœud (hors rayon de la poignée). */
  flowContainerRef?: RefObject<HTMLElement>
}

export interface UseReactFlowHandlersReturn {
  edgeIdsToDelete: string[] | null
  edgeLabelEdit: EdgeLabelEditState | null
  setEdgeLabelEdit: (v: EdgeLabelEditState | null) => void
  fitViewRequestedAfterDimensionsRef: React.MutableRefObject<boolean>
  onNodesChange: (changes: NodeChange[]) => void
  onEdgesChange: (changes: EdgeChange[]) => void
  onConfirmDeleteEdges: () => void
  onCancelDeleteEdges: () => void
  onNodeClick: (event: React.MouseEvent, node: Node) => void
  onNodeDoubleClick: (event: React.MouseEvent, node: Node) => void
  onPaneClick: () => void
  onConnect: (connection: Connection) => void
  onConnectStart: (event: React.MouseEvent | React.TouchEvent, params: { nodeId: string | null; handleId: string | null }) => void
  onConnectEnd: (event: MouseEvent | TouchEvent) => void
  isValidConnection: (connection: Connection) => boolean
  onNodeDragStart: (event: React.MouseEvent, node: Node) => void
  onNodeDragStop: (event: React.MouseEvent, node: Node) => void
  handleEdgeLabelConfirm: (newText: string) => void
}

const isValidConnection = (connection: Connection): boolean =>
  isConnectionAllowed(connection.source, connection.target)

function findChoice(nodes: Node[], nodeId: string, choiceIndex: number): SlotChoice | undefined {
  return (nodes.find((node) => node.id === nodeId)?.data?.choices as SlotChoice[] | undefined)?.[choiceIndex]
}

function isDialogueNodeWithoutChoices(nodes: Node[], nodeId: string): boolean {
  const node = nodes.find((n) => n.id === nodeId)
  if (node?.type !== 'dialogueNode') return false
  const choices = (node.data as { choices?: unknown[] } | undefined)?.choices
  return !choices || choices.length === 0
}

function isChoiceHandle(handleId: string | null): boolean {
  if (!handleId) return false
  if (handleId.startsWith('choice:')) return true
  if (/^choice-\d+$/.test(handleId)) return true
  return false
}

/**
 * Cartes de la scène (voie courte de 20.2, écart à ADR-007 confirmé en 20.7) : pendant le
 * glisser, les positions restent hors du store du graphe (`graphViewStore.dragPositions`),
 * qui les reçoit en une fois au lâcher.
 */
function usesDragOverlay(): boolean {
  return isTextCardsWorkingLayout(useGraphStore.getState().layout)
}

function farEdgeIdsOf(nodes: Node[], edges: Edge[]): Set<string> {
  const drawn = projectTextCardGraph(nodes, edges)
  return findFarEdgeIds(drawn.nodes, drawn.edges)
}

export function useReactFlowHandlers(
  fitViewRequestedAfterDimensionsRef: React.MutableRefObject<boolean>,
  options?: UseReactFlowHandlersOptions
): UseReactFlowHandlersReturn {
  const [edgeIdsToDelete, setEdgeIdsToDelete] = useState<string[] | null>(null)
  const [edgeLabelEdit, setEdgeLabelEdit] = useState<EdgeLabelEditState | null>(null)

  const pendingChoiceConnectionRef = useRef<PendingChoiceConnection | null>(null)
  const dragStartPositionsRef = useRef<Record<string, { x: number; y: number }> | null>(null)
  const dragGroupModeRef = useRef<DragGroupMode>(null)
  /** Multi-sélection : nœud saisi et barres de test emportées sans être sélectionnées. */
  const multiDragRef = useRef<{ primaryId: string; followerIds: string[] } | null>(null)
  const positionRafRef = useRef<number | null>(null)
  const pendingPositionsRef = useRef<Record<string, { x: number; y: number }>>({})
  /**
   * Vrai seulement entre `onNodeDragStart` et `onNodeDragStop`, qui écrit l'overlay dans le
   * store. Tout autre déplacement (rectangle de sélection, flèches) écrit le store aussitôt.
   */
  const overlayDragRef = useRef(false)

  const {
    setSelectedNode,
    setSelectedNodes,
    clearSelection,
    updateNodePosition,
    moveNodes,
    updateNodeDimensionsBatch,
    markDirty,
    _pushUndoSnapshot,
    connectNodes,
    linkTestOutcome,
    disconnectNodes,
    updateChoiceEdgeLabel,
    runAsSingleUndoStep,
  } = useGraphStore()

  useEffect(() => {
    return () => {
      if (positionRafRef.current !== null) {
        cancelAnimationFrame(positionRafRef.current)
        positionRafRef.current = null
      }
      useGraphViewStore.getState().setDragPositions(null)
    }
  }, [])

  const edgeLabelEditRequest = useGraphViewStore((s) => s.edgeLabelEditRequest)
  useEffect(() => {
    if (!edgeLabelEditRequest) return
    const { edgeId } = edgeLabelEditRequest
    useGraphViewStore.getState().clearEdgeLabelEdit()
    const state = useGraphStore.getState()
    const edge = state.edges.find((e) => e.id === edgeId)
    if (!edge || (edge.data as { edgeType?: string })?.edgeType !== 'choice') return
    const sourceNode = state.nodes.find((n) => n.id === edge.source)
    const choiceIndex = (edge.data as { choiceIndex?: number })?.choiceIndex
    if (
      choiceIndex == null ||
      !sourceNode?.data?.choices ||
      !Array.isArray(sourceNode.data.choices) ||
      sourceNode.data.choices[choiceIndex] == null
    )
      return
    const choice = sourceNode.data.choices[choiceIndex] as { text?: string }
    setEdgeLabelEdit({
      edgeId: edge.id,
      sourceId: edge.source,
      choiceIndex,
      initialText: choice.text ?? '',
    })
  }, [edgeLabelEditRequest])

  const flushPositionUpdate = useCallback(() => {
    const pendingEntries = Object.entries(pendingPositionsRef.current)
    if (pendingEntries.length > 0) {
      const pending = pendingPositionsRef.current
      pendingPositionsRef.current = {}
      if (overlayDragRef.current) {
        const view = useGraphViewStore.getState()
        view.setDragPositions({ ...view.dragPositions, ...pending })
      } else {
        for (const [nodeId, position] of pendingEntries) {
          updateNodePosition(nodeId, position, true)
        }
      }
    }
    positionRafRef.current = null
  }, [updateNodePosition])

  const schedulePositionUpdate = useCallback(
    (nodeId: string, position: { x: number; y: number }) => {
      pendingPositionsRef.current[nodeId] = position
      if (positionRafRef.current === null) {
        positionRafRef.current = requestAnimationFrame(flushPositionUpdate)
      }
    },
    [flushPositionUpdate]
  )

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      const dimensionUpdates: Record<string, { width: number; height: number }> = {}
      const removedIds = changes.flatMap((c) => (c.type === 'remove' && c.id ? [c.id] : []))
      if (removedIds.length > 0) {
        // Retour arrière : sans question, toast « Annuler » (story 20.18 lot C). React Flow vient
        // de proposer aussi les liens de ces nœuds (`onEdgesChange`, avant celui-ci) : partis avec
        // eux, ils ne demandent pas de confirmation.
        removeNodesWithUndoToast(removedIds)
        const remaining = new Set(useGraphStore.getState().edges.map((edge) => edge.id))
        setEdgeIdsToDelete((pending) => {
          const kept = pending?.filter((id) => remaining.has(id)) ?? []
          return kept.length > 0 ? kept : null
        })
      }
      for (const change of changes) {
        if (change.type === 'select' && change.id !== undefined) {
          const state = useGraphStore.getState()
          const currentIds = state.selectedNodeIds
          let nextIds: string[]
          if (change.selected) {
            nextIds = currentIds.includes(change.id) ? currentIds : [...currentIds, change.id]
          } else {
            nextIds = currentIds.filter((id) => id !== change.id)
          }
          const currentSet = new Set(currentIds)
          const changed =
            currentSet.size !== nextIds.length || nextIds.some((id) => !currentSet.has(id))
          if (changed) setSelectedNodes(nextIds)
          continue
        }
        if (change.type === 'position' && change.position && change.id) {
          const isDragging = 'dragging' in change && change.dragging
          const groupMode = dragGroupModeRef.current
          const groupStarts = dragStartPositionsRef.current

          if (
            isDragging &&
            groupMode === 'with-children' &&
            groupStarts &&
            groupStarts[change.id]
          ) {
            const primaryId = change.id
            const origin = groupStarts[primaryId]
            const dx = change.position.x - origin.x
            const dy = change.position.y - origin.y
            schedulePositionUpdate(primaryId, change.position)
            for (const id of Object.keys(groupStarts)) {
              if (id === primaryId) continue
              const s = groupStarts[id]
              schedulePositionUpdate(id, { x: s.x + dx, y: s.y + dy })
            }
            continue
          }

          if (!isDragging && groupMode === 'with-children') {
            continue
          }

          const multiDrag = multiDragRef.current
          if (isDragging && groupMode === 'multi' && groupStarts && multiDrag?.primaryId === change.id) {
            const origin = groupStarts[change.id]
            if (origin) {
              const dx = change.position.x - origin.x
              const dy = change.position.y - origin.y
              for (const id of multiDrag.followerIds) {
                const s = groupStarts[id]
                if (s) schedulePositionUpdate(id, { x: s.x + dx, y: s.y + dy })
              }
            }
          }

          if (isDragging) {
            schedulePositionUpdate(change.id, change.position)
          } else {
            updateNodePosition(change.id, change.position)
          }
          continue
        }
        if (change.type === 'dimensions' && change.id && 'dimensions' in change) {
          const dims = (change as { dimensions?: { width?: number; height?: number } }).dimensions
          if (dims && typeof dims.width === 'number' && typeof dims.height === 'number') {
            dimensionUpdates[change.id] = { width: dims.width, height: dims.height }
          }
        }
      }
      if (Object.keys(dimensionUpdates).length > 0) {
        const batch = { ...dimensionUpdates }
        requestAnimationFrame(() => {
          updateNodeDimensionsBatch(batch)
          if (!fitViewRequestedAfterDimensionsRef.current) {
            fitViewRequestedAfterDimensionsRef.current = true
            useGraphViewStore.getState().requestFitView()
          }
        })
      }
    },
    [
      setSelectedNodes,
      updateNodePosition,
      updateNodeDimensionsBatch,
      schedulePositionUpdate,
      fitViewRequestedAfterDimensionsRef,
    ]
  )

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    // Cartes : React Flow ne propose ici que les liens d'une carte supprimée, qui partent avec elle.
    // Un fil sélectionné se délie par ses propres touches (`GraphCanvas`).
    if (isTextCardsWorkingLayout(useGraphStore.getState().layout)) return
    const removeIds = changes
      .filter((c): c is { type: 'remove'; id: string } => c.type === 'remove' && Boolean(c.id))
      .map((c) => c.id)
    if (removeIds.length > 0) {
      setEdgeIdsToDelete(removeIds)
    }
  }, [])

  const onConfirmDeleteEdges = useCallback(() => {
    if (!edgeIdsToDelete || edgeIdsToDelete.length === 0) return
    runAsSingleUndoStep(() => {
      for (const id of edgeIdsToDelete) {
        disconnectNodes(id, true)
      }
    })
    markDirty()
    setEdgeIdsToDelete(null)
  }, [edgeIdsToDelete, disconnectNodes, markDirty, runAsSingleUndoStep])

  const onCancelDeleteEdges = useCallback(() => {
    setEdgeIdsToDelete(null)
  }, [])

  const onNodeClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      if (event.shiftKey) return
      setSelectedNode(node.id)
    },
    [setSelectedNode]
  )

  const onNodeDoubleClick = useCallback((_event: React.MouseEvent, node: Node) => {
    useGraphViewStore.getState().focusNode(node.id)
  }, [])

  const onPaneClick = useCallback(() => {
    clearSelection()
  }, [clearSelection])

  const onOutcomeNeeded = options?.onOutcomeNeeded
  const onConnect = useCallback(
    (connection: Connection) => {
      pendingChoiceConnectionRef.current = null
      if (!connection.source || !connection.target) return
      const sourceHandle = connection.sourceHandle || ''
      // Cartes : les issues partent de la réponse, sa barre de test n'est pas à l'écran.
      const { nodes, layout } = useGraphStore.getState()
      const port = isTextCardsWorkingLayout(layout)
        ? parseChoicePort(connection.source, sourceHandle, nodes)
        : undefined
      if (port?.outcome) {
        linkTestOutcome(connection.source, port.choiceIndex, port.outcome, connection.target)
        return
      }
      const choice = port && findChoice(nodes, connection.source, port.choiceIndex)
      if (port && choice && choiceHasNonemptyTest(choice)) {
        onOutcomeNeeded?.({ sourceNodeId: connection.source, choiceIndex: port.choiceIndex }, connection.target)
        return
      }
      let connectionType = 'default'
      let choiceIndex: number | undefined
      if (sourceHandle.startsWith('choice:') || sourceHandle.startsWith('choice-')) {
        connectionType = 'choice'
        choiceIndex = getChoiceIndexFromSourceHandle(
          connection.source,
          sourceHandle,
          useGraphStore.getState().nodes
        )
      } else if (sourceHandle === 'success') {
        connectionType = 'success'
      } else if (sourceHandle === 'failure') {
        connectionType = 'failure'
      } else if (sourceHandle === 'critical-success') {
        connectionType = 'critical-success'
      } else if (sourceHandle === 'critical-failure') {
        connectionType = 'critical-failure'
      } else if (!sourceHandle && isDialogueNodeWithoutChoices(nodes, connection.source)) {
        // Port sans id d'une réplique sans réponse (« SUITE → ») : sa seule suite, qui remplace
        // l'ancienne. En `default`, une seconde arête s'ajoutait et `nextNode` restait inchangé.
        connectionType = 'nextNode'
      }
      connectNodes(
        connection.source,
        connection.target,
        choiceIndex,
        connectionType,
        connection.sourceHandle ?? undefined
      )
    },
    [connectNodes, linkTestOutcome, onOutcomeNeeded]
  )

  const onConnectStart = useCallback(
    (_event: React.MouseEvent | React.TouchEvent, params: { nodeId: string | null; handleId: string | null }) => {
      if (!params.nodeId || !isChoiceHandle(params.handleId)) {
        pendingChoiceConnectionRef.current = null
        return
      }
      pendingChoiceConnectionRef.current = {
        sourceNodeId: params.nodeId,
        sourceHandleId: params.handleId as string,
      }
    },
    []
  )

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent) => {
      const pending = pendingChoiceConnectionRef.current
      pendingChoiceConnectionRef.current = null
      if (!pending || !options?.getFlowPosition || !options?.onChoiceDropOnPane) return

      // Si onConnect n'a pas été appelé (curseur hors rayon de la poignée cible) mais que
      // l'utilisateur a lâché au-dessus d'un nœud, on complète la connexion comme onConnect.
      const container = options.flowContainerRef?.current ?? null
      const targetUnderPointer = container
        ? resolveReactFlowNodeIdUnderPointer(event, container)
        : null
      if (targetUnderPointer === pending.sourceNodeId) return
      if (targetUnderPointer) {
        onConnect({
          source: pending.sourceNodeId,
          target: targetUnderPointer,
          sourceHandle: pending.sourceHandleId,
          targetHandle: null,
        })
        return
      }

      const position = options.getFlowPosition(event)
      options.onChoiceDropOnPane(position, pending)
    },
    [options, onConnect]
  )

  const onNodeDragStart = useCallback(
    (event: React.MouseEvent, node: Node) => {
      _pushUndoSnapshot()
      overlayDragRef.current = usesDragOverlay()
      const state = useGraphStore.getState()
      const ids = state.selectedNodeIds
      const nodes = state.nodes
      const edges = state.edges

      if (ids.length > 1 && ids.includes(node.id)) {
        const positions: Record<string, { x: number; y: number }> = {}
        for (const id of ids) {
          const n = nodes.find((nd) => nd.id === id)
          if (n) positions[id] = { x: n.position.x, y: n.position.y }
        }
        // Les barres de test suivent leur parent, comme au glisser simple.
        const followerIds = edges
          .filter((e) => ids.includes(e.source) && e.target.startsWith('test-node-') && !ids.includes(e.target))
          .map((e) => e.target)
        for (const id of followerIds) {
          const n = nodes.find((nd) => nd.id === id)
          if (n) positions[id] = { x: n.position.x, y: n.position.y }
        }
        dragStartPositionsRef.current = positions
        dragGroupModeRef.current = 'multi'
        multiDragRef.current = { primaryId: node.id, followerIds: [...new Set(followerIds)] }
        return
      }

      // Ctrl = nœud seul. TestNode (4 handles) = nœud seul aussi : ses
      // « enfants » sont des résultats de test, pas une suite narrative à emporter.
      const isTestNode =
        node.type === 'testNode' ||
        node.id.startsWith('test-node-') ||
        node.id.startsWith('test:')
      if (event.ctrlKey || isTestNode) {
        const start = nodes.find((nd) => nd.id === node.id)?.position
        dragStartPositionsRef.current = start ? { [node.id]: { x: start.x, y: start.y } } : null
        dragGroupModeRef.current = null
        return
      }

      // Cartes : un lien lointain n'a pas de fil jusqu'à sa cible, elle ne suit donc pas.
      const farEdgeIds = overlayDragRef.current ? farEdgeIdsOf(nodes, edges) : null
      const descendantIds = collectOutgoingDescendantIds(
        node.id,
        farEdgeIds ? edges.filter((edge) => !farEdgeIds.has(edge.id)) : edges
      )
      const dragIds = [node.id, ...descendantIds]
      const positions: Record<string, { x: number; y: number }> = {}
      for (const id of dragIds) {
        const n = nodes.find((nd) => nd.id === id)
        if (n) positions[id] = { x: n.position.x, y: n.position.y }
      }
      dragStartPositionsRef.current = positions
      dragGroupModeRef.current = 'with-children'
    },
    [_pushUndoSnapshot]
  )

  const onNodeDragStop = useCallback(
    (_event: React.MouseEvent, node: Node) => {
      if (positionRafRef.current !== null) {
        cancelAnimationFrame(positionRafRef.current)
        positionRafRef.current = null
      }
      pendingPositionsRef.current = {}
      const startPositions = dragStartPositionsRef.current
      const groupMode = dragGroupModeRef.current
      const ids = useGraphStore.getState().selectedNodeIds
      const overlay = overlayDragRef.current
      overlayDragRef.current = false
      /** Positions finales : une écriture par nœud, ou une seule pour tout le groupe. */
      const commit = (moves: Record<string, { x: number; y: number }>) => {
        if (overlay) {
          moveNodes(moves)
          useGraphViewStore.getState().setDragPositions(null)
          return
        }
        for (const [id, position] of Object.entries(moves)) updateNodePosition(id, position, true)
      }
      const movedGroup = (starts: Record<string, { x: number; y: number }>) => {
        const dx = node.position.x - starts[node.id].x
        const dy = node.position.y - starts[node.id].y
        return Object.fromEntries(
          Object.entries(starts).map(([id, start]) => [id, { x: start.x + dx, y: start.y + dy }])
        )
      }
      if (startPositions && ids.length > 1 && ids.includes(node.id)) {
        commit(movedGroup(startPositions))
        markDirty()
      } else if (
        groupMode === 'with-children' &&
        startPositions &&
        startPositions[node.id]
      ) {
        commit(movedGroup(startPositions))
        markDirty()
      } else {
        // Les frames du glisser ont déjà posé la position (sans marquer) : au lâcher,
        // updateNodePosition la voit inchangée, c'est donc ici qu'on marque à sauvegarder.
        commit({ [node.id]: node.position })
        const start = startPositions?.[node.id]
        if (
          !start ||
          Math.abs(start.x - node.position.x) > 0.1 ||
          Math.abs(start.y - node.position.y) > 0.1
        ) {
          markDirty()
        }
      }
      dragStartPositionsRef.current = null
      dragGroupModeRef.current = null
      multiDragRef.current = null
    },
    [updateNodePosition, moveNodes, markDirty]
  )

  const handleEdgeLabelConfirm = useCallback(
    (newText: string) => {
      if (!edgeLabelEdit) return
      updateChoiceEdgeLabel(edgeLabelEdit.edgeId, newText.trim())
      setEdgeLabelEdit(null)
    },
    [edgeLabelEdit, updateChoiceEdgeLabel]
  )

  return {
    edgeIdsToDelete,
    edgeLabelEdit,
    setEdgeLabelEdit,
    fitViewRequestedAfterDimensionsRef,
    onNodesChange,
    onEdgesChange,
    onConfirmDeleteEdges,
    onCancelDeleteEdges,
    onNodeClick,
    onNodeDoubleClick,
    onPaneClick,
    onConnect,
    onConnectStart,
    onConnectEnd,
    isValidConnection,
    onNodeDragStart,
    onNodeDragStop,
    handleEdgeLabelConfirm,
  }
}

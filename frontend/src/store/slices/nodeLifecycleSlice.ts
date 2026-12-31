/** Création, copie et suppression de nœuds. */
import type { StateCreator } from 'zustand'
import type { Node } from 'reactflow'
import type { GraphState } from '../types/graphState'
import { appendEdgesOfNewDialogueNode, cloneNodeData } from '../../utils/graphNodeCreation'
import { withoutDialogueNode, withoutTestNode } from '../../utils/graphNodeDeletion'
import { normalizeTestBars } from '../../utils/graphNormalizers'
import { randomUuid } from '../../utils/randomId'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type NodeLifecycleSlice = Pick<
  GraphState,
  | 'addNode'
  | 'createEmptyNode'
  | 'deleteNode'
  | 'batchDeleteNodes'
  | 'duplicateNode'
>

/** Offsets pour la duplication (Story 1.7 - Task 1.3). */
const DUPLICATE_OFFSET_X = 50
const DUPLICATE_OFFSET_Y = 50

export const createNodeLifecycleSlice: StateCreator<GraphState, [], [], NodeLifecycleSlice> = (set, get) => ({
  addNode: (node: Node) => {
    runGraphTransaction(get, set, (state) => {
      const newNodes = [...state.nodes, node]
      const normalized = normalizeTestBars(
        newNodes,
        state.edges,
        state.layout as { nodes?: Record<string, { x: number; y: number }> } | null
      )
      const edgesToSet =
        node.type === 'dialogueNode'
          ? appendEdgesOfNewDialogueNode(node.id, state.edges, normalized.edges)
          : normalized.edges
      return {
        nodes: normalized.nodes,
        edges: edgesToSet,
        dialogueMetadata: {
          ...state.dialogueMetadata,
          node_count: normalized.nodes.length,
          edge_count: edgesToSet.length,
        },
      }
    })
  },

  createEmptyNode: (position?: { x: number; y: number }) => {
    const id = `manual-${randomUuid()}`
    const pos = position ?? { x: 0, y: 0 }
    const node: Node = {
      id,
      type: 'dialogueNode',
      position: pos,
      data: { id, title: '', speaker: '', line: '', choices: [] },
    }
    return node
  },

  deleteNode: (nodeId: string, skipMarkDirty = false, skipPushUndoSnapshot = false) => {
    runGraphTransaction(
      get,
      set,
      (state) =>
        nodeId.startsWith('test-node-') || nodeId.startsWith('test:')
          ? withoutTestNode(nodeId, state)
          : withoutDialogueNode(nodeId, state),
      { skipUndo: skipPushUndoSnapshot, skipMarkDirty },
    )
  },

  batchDeleteNodes: (nodeIds: string[]) => {
    const deleted: string[] = []
    const failed: Array<{ id: string; reason?: string }> = []
    let state = get()
    const toDelete = nodeIds.filter((id) => state.nodes.some((n) => n.id === id))
    if (toDelete.length > 0) get()._pushUndoSnapshot()
    for (const id of nodeIds) {
      if (!state.nodes.some((n) => n.id === id)) {
        failed.push({ id, reason: 'réplique introuvable' })
        continue
      }
      try {
        get().deleteNode(id, true, true)
        deleted.push(id)
      } catch (err) {
        failed.push({
          id,
          reason: err instanceof Error ? err.message : String(err),
        })
      }
      state = get()
    }
    if (deleted.length > 0) get().markDirty()
    return { deleted, failed }
  },

  duplicateNode: (nodeId: string) => {
    const state = get()
    const originalNode = state.nodes.find((n) => n.id === nodeId)
    if (!originalNode || originalNode.type !== 'dialogueNode') return null

    const id = `manual-${randomUuid()}`
    const position = {
      x: originalNode.position.x + DUPLICATE_OFFSET_X,
      y: originalNode.position.y + DUPLICATE_OFFSET_Y,
    }
    const data = cloneNodeData(originalNode.data as Record<string, unknown>, id)
    const newNode: Node = { id, type: 'dialogueNode', position, data }

    state.addNode(newNode)
    state.setSelectedNode(id)
    return newNode
  },
})

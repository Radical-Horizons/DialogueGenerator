/**
 * Slice layout du store graphe : applyAutoLayout, updateNodePosition, updateNodeDimensions, updateNodeDimensionsBatch.
 */
import type { StateCreator } from 'zustand'
import type { Node } from 'reactflow'
import type { GraphState } from '../types/graphState'
import { normalizeTestBarsAfterLayout } from '../../utils/graphNormalizers'
import { syncDocAndLayout } from '../../utils/syncDocLayout'
import { relayoutTextCards, TEXT_CARDS_DIRECTION_KEY } from '../../utils/textCardLayout'

export type LayoutSlice = Pick<
  GraphState,
  | 'applyAutoLayout'
  | 'updateNodePosition'
  | 'moveNodes'
  | 'updateNodeDimensions'
  | 'updateNodeDimensionsBatch'
>

export const createLayoutSlice: StateCreator<GraphState, [], [], LayoutSlice> = (set, get) => ({
  applyAutoLayout: (direction) => {
    get()._pushUndoSnapshot()
    const state = get()
    // De gauche à droite, ou de haut en bas dans l'ordre des frères du graphe d'avant (`nodesTB`) ;
    // la direction s'enregistre sous `nodesLRDirection`, que suivent les générations suivantes.
    const nodes = normalizeTestBarsAfterLayout(
      relayoutTextCards(state.nodes, state.edges, state.layout, state.layoutSpacingMode, direction),
      state.edges
    ).nodes
    const layout = state.layout && { ...state.layout, [TEXT_CARDS_DIRECTION_KEY]: direction }
    set({
      nodes,
      // `layout` est la source des positions projetées : sans ce sync, le déplacement suivant
      // rejoue les anciennes positions et annule la disposition.
      ...(state.document != null && layout != null
        ? syncDocAndLayout(nodes, state.edges, layout, state.document as Record<string, unknown>)
        : { layout }),
    })
    get().markDirty()
  },

  updateNodePosition: (
    nodeId: string,
    position: { x: number; y: number },
    skipMarkDirty?: boolean,
    pushUndoSnapshot?: boolean
  ) => {
    const node = get().nodes.find((n) => n.id === nodeId)
    const positionChanged =
      !node ||
      Math.abs(node.position.x - position.x) > 0.1 ||
      Math.abs(node.position.y - position.y) > 0.1

    // Guard: skip store update entirely if position hasn't changed to prevent StoreUpdater loops.
    if (!positionChanged) return
    if (pushUndoSnapshot) get()._pushUndoSnapshot()
    get().moveNodes({ [nodeId]: position })
    if (!skipMarkDirty) get().markDirty()
  },

  // Rien d'autre ne dépend de la position (les barres de test ont la leur dans le layout) :
  // reprojeter tout le document à chaque image du glisser coûtait ~250 ms à 500 répliques.
  moveNodes: (positions) => {
    const state = get()
    set({
      nodes: state.nodes.map((n) => (positions[n.id] ? { ...n, position: positions[n.id] } : n)),
      layout: {
        ...state.layout,
        nodes: { ...(state.layout?.nodes as Record<string, unknown>), ...positions },
      },
    })
  },

  updateNodeDimensions: (nodeId: string, dimensions: { width: number; height: number }) => {
    set((state) => {
      const currentNode = state.nodes.find((n) => n.id === nodeId)
      if (!currentNode) return state
      const currentMeasured = (
        currentNode as Node & { measured?: { width?: number; height?: number } }
      ).measured as { width?: number; height?: number } | undefined
      const currentWidth = currentMeasured?.width ?? currentNode.width
      const currentHeight = currentMeasured?.height ?? currentNode.height
      const widthChanged = Math.abs((currentWidth ?? 0) - dimensions.width) > 0.1
      const heightChanged = Math.abs((currentHeight ?? 0) - dimensions.height) > 0.1
      if (!widthChanged && !heightChanged) return state

      return {
        nodes: state.nodes.map((node) =>
          node.id === nodeId
            ? {
                ...node,
                measured: { width: dimensions.width, height: dimensions.height },
                width: dimensions.width,
                height: dimensions.height,
              }
            : node
        ),
      }
    })
  },

  updateNodeDimensionsBatch: (updates) => {
    if (Object.keys(updates).length === 0) return
    set((state) => {
      let hasChange = false
      const nextNodes = state.nodes.map((node) => {
        const dims = updates[node.id]
        if (!dims) return node
        const currentMeasured = (
          node as Node & { measured?: { width?: number; height?: number } }
        ).measured as { width?: number; height?: number } | undefined
        const currentWidth = currentMeasured?.width ?? node.width
        const currentHeight = currentMeasured?.height ?? node.height
        const widthChanged = Math.abs((currentWidth ?? 0) - dims.width) > 0.1
        const heightChanged = Math.abs((currentHeight ?? 0) - dims.height) > 0.1
        if (!widthChanged && !heightChanged) return node
        hasChange = true
        return {
          ...node,
          measured: { width: dims.width, height: dims.height },
          width: dims.width,
          height: dims.height,
        }
      })
      return hasChange ? { nodes: nextNodes } : state
    })
  },
})

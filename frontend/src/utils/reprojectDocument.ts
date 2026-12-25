import type { Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import { documentToGraph } from './documentToGraph'
import { normalizeTestBars } from './graphNormalizers'
import { mergeLayoutWithNodePositions } from './syncDocLayout'

/**
 * Rend à chaque nœud reconstruit la taille déjà mesurée. Sans elle, React Flow masque toutes les
 * cartes jusqu'à la mesure suivante, et la carte qui avait le focus le perd.
 */
function withMeasuredSizes(rebuilt: Node[], previous: Node[]): Node[] {
  const before = new Map(previous.map((node) => [node.id, node]))
  return rebuilt.map((node) => {
    const known = before.get(node.id)
    if (!known?.width || !known.height || known.type !== node.type) return node
    return { ...node, width: known.width, height: known.height }
  })
}

/** Graphe, layout et compteurs reprojetés depuis un document modifié (document source de vérité). */
export function reprojectDocument(doc: Record<string, unknown>, state: GraphState): Partial<GraphState> {
  const layoutPositions = state.layout as { nodes?: Record<string, { x: number; y: number }> }
  const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(doc, layoutPositions)
  const normalized = normalizeTestBars(projectedNodes, projectedEdges, layoutPositions)
  return {
    document: doc,
    layout: mergeLayoutWithNodePositions(state.layout, normalized.nodes),
    nodes: withMeasuredSizes(normalized.nodes, state.nodes),
    edges: normalized.edges,
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: normalized.nodes.length,
      edge_count: normalized.edges.length,
    },
  }
}

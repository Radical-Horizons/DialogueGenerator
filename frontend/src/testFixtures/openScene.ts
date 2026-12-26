import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import type { GraphState } from '../store/types/graphState'
import { mergeLayoutWithNodePositions } from '../utils/syncDocLayout'

/**
 * Pose une scène ouverte dans le store : ses cartes, et le document et la disposition dont elles
 * viennent. Dans l'app l'un ne va jamais sans l'autre, et toute écriture passe par le document.
 */
export function openScene({ nodes, edges = [], ...state }: Partial<GraphState> & { nodes: Node[] }): void {
  useGraphStore.setState({
    nodes,
    edges,
    document: {
      schemaVersion: '1.1.0',
      nodes: structuredClone(nodes.filter((n) => n.type !== 'testNode').map((n) => ({ ...n.data, id: n.id }))),
    },
    layout: mergeLayoutWithNodePositions(null, nodes),
    ...state,
  })
}

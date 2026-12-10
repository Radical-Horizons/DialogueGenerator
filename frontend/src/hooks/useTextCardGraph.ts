/**
 * Graphe que dessine le canvas (story 20.8) : celui du store hors de la scène ; sur les cartes, sa
 * projection sans barres de test, ses liens lointains et les issues par lesquelles on arrive.
 * Chaque valeur garde son identité tant que son contenu ne change pas : une frappe dans une
 * réplique ne redessine aucun lien (20.2).
 */
import { useMemo, useRef } from 'react'
import type { Edge, Node } from 'reactflow'
import { sameArrayOr, sameSetOr } from '../utils/reuseUnchanged'
import { findFarEdgeIds, incomingOutcomesByCard, projectTextCardGraph } from '../utils/textCardGraph'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'

const NO_FAR_EDGE: ReadonlySet<string> = new Set()
const NO_OUTCOME: ReadonlyMap<string, TestOutcomeHandle[]> = new Map()

export interface TextCardGraph {
  nodes: Node[]
  edges: Edge[]
  nodeIds: ReadonlySet<string>
  farEdgeIds: ReadonlySet<string>
  incomingOutcomes: ReadonlyMap<string, TestOutcomeHandle[]>
}

export function useTextCardGraph(textCards: boolean, storeNodes: Node[], storeEdges: Edge[]): TextCardGraph {
  const previousEdgesRef = useRef<Edge[] | null>(null)
  const previousIdsRef = useRef<Set<string> | null>(null)

  const projected = useMemo(
    () => (textCards ? projectTextCardGraph(storeNodes, storeEdges) : { nodes: storeNodes, edges: storeEdges }),
    [textCards, storeNodes, storeEdges]
  )
  const { nodes } = projected
  const edges = useMemo(() => {
    previousEdgesRef.current = sameArrayOr(previousEdgesRef.current, projected.edges)
    return previousEdgesRef.current
  }, [projected])
  const nodeIds = useMemo(() => {
    previousIdsRef.current = sameSetOr(previousIdsRef.current, new Set(nodes.map((node) => node.id)))
    return previousIdsRef.current
  }, [nodes])
  const farEdgeIds = useMemo(
    () => (textCards ? findFarEdgeIds([...nodeIds].map((id) => ({ id })), edges) : NO_FAR_EDGE),
    [textCards, nodeIds, edges]
  )
  const incomingOutcomes = useMemo(
    () => (textCards ? incomingOutcomesByCard(edges, farEdgeIds) : NO_OUTCOME),
    [textCards, edges, farEdgeIds]
  )
  return useMemo(
    () => ({ nodes, edges, nodeIds, farEdgeIds, incomingOutcomes }),
    [nodes, edges, nodeIds, farEdgeIds, incomingOutcomes]
  )
}

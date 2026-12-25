/**
 * Graphe que dessine le canvas (story 20.8) : celui du store sans ses barres de test, avec ses
 * liens lointains et les issues par lesquelles on arrive.
 * Chaque valeur garde son identité tant que son contenu ne change pas : une frappe dans une
 * réplique ne redessine aucun lien (20.2).
 */
import { useMemo, useRef } from 'react'
import type { Edge, Node } from 'reactflow'
import { sameArrayOr, sameSetOr } from '../utils/reuseUnchanged'
import { findFarEdgeIds, incomingOutcomesByCard, projectTextCardGraph } from '../utils/textCardGraph'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'

export interface TextCardGraph {
  nodes: Node[]
  edges: Edge[]
  nodeIds: ReadonlySet<string>
  farEdgeIds: ReadonlySet<string>
  incomingOutcomes: ReadonlyMap<string, TestOutcomeHandle[]>
}

export function useTextCardGraph(storeNodes: Node[], storeEdges: Edge[]): TextCardGraph {
  const previousEdgesRef = useRef<Edge[] | null>(null)
  const previousIdsRef = useRef<Set<string> | null>(null)

  const projected = useMemo(() => projectTextCardGraph(storeNodes, storeEdges), [storeNodes, storeEdges])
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
    () => findFarEdgeIds([...nodeIds].map((id) => ({ id })), edges),
    [nodeIds, edges]
  )
  const incomingOutcomes = useMemo(() => incomingOutcomesByCard(edges, farEdgeIds), [edges, farEdgeIds])
  return useMemo(
    () => ({ nodes, edges, nodeIds, farEdgeIds, incomingOutcomes }),
    [nodes, edges, nodeIds, farEdgeIds, incomingOutcomes]
  )
}

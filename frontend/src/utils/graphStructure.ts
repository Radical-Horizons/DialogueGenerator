/**
 * Le graphe vu par sa seule forme : ids et types des nœuds, extrémités des liens. Une frappe, un
 * glisser ou une mesure recréent `nodes`, mais pas cette forme : ce qui n'en dépend que d'elle
 * (validation, ouverture d'une scène) garde le même objet et ne se redessine pas.
 */
import type { Edge, Node } from 'reactflow'

/** Sans `data` ni `position` : ces nœuds peuvent dater d'avant les dernières frappes. */
export interface GraphStructure {
  nodes: ReadonlyArray<Pick<Node, 'id' | 'type'>>
  edges: ReadonlyArray<Pick<Edge, 'source' | 'target'>>
}

function sameItems<T>(before: readonly T[], after: readonly T[], same: (a: T, b: T) => boolean): boolean {
  if (before === after) return true
  return before.length === after.length && after.every((item, i) => item === before[i] || same(before[i], item))
}

/** Une seule comparaison par changement du store, quel que soit le nombre d'abonnés. */
let seen: GraphStructure = { nodes: [], edges: [] }
let structure: GraphStructure = seen

export function selectGraphStructure({ nodes, edges }: GraphStructure): GraphStructure {
  if (nodes === seen.nodes && edges === seen.edges) return structure
  seen = { nodes, edges }
  const sameShape =
    sameItems(structure.nodes, nodes, (a, b) => a.id === b.id && a.type === b.type) &&
    sameItems(structure.edges, edges, (a, b) => a.source === b.source && a.target === b.target)
  if (!sameShape) structure = seen
  return structure
}

/**
 * Répliques écrites de la scène ouverte, comptées comme le serveur (`count_replies`) : une réplique
 * vide n'en est pas une, une barre de test non plus (son `line` porte le texte de sa réponse).
 */
import type { Node } from 'reactflow'

let counted: { nodes: readonly Node[]; count: number } = { nodes: [], count: 0 }

/** Un seul parcours par changement du graphe, quel que soit le nombre d'abonnés. */
export function selectWrittenReplyCount({ nodes }: { nodes: readonly Node[] }): number {
  if (nodes !== counted.nodes) {
    const written = nodes.filter(
      ({ type, data }) => type !== 'testNode' && typeof data?.line === 'string' && data.line.trim(),
    )
    counted = { nodes, count: written.length }
  }
  return counted.count
}

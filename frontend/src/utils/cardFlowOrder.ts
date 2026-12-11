/**
 * Ordre de TAB entre les cartes de la scène (story 18.9, lot B) : l'ordre du flux. Rang = distance
 * la plus courte depuis l'ouverture sur le graphe dessiné, celle de la disposition et des liens
 * lointains ; une carte détachée compte depuis sa propre racine. L'ouverture vient toujours en
 * premier (c'est là qu'on entre en avançant). À rang égal, de haut en bas
 * (disposition « De gauche à droite ») ou de gauche à droite (« De haut en bas »), puis par id.
 */
import type { Edge } from 'reactflow'
import { breadthFirstDepths } from './dagreLayout'
import { OPENING_CARD_ID } from './textCardGraph'
import type { TextCardLayoutDirection } from './textCardLayout'

export interface FlowCard {
  id: string
  position: { x: number; y: number }
}

export function cardFlowOrder(
  cards: readonly FlowCard[],
  edges: ReadonlyArray<Pick<Edge, 'source' | 'target'>>,
  direction: TextCardLayoutDirection
): string[] {
  const ids = new Set(cards.map((card) => card.id))
  const drawn = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)) as Edge[]
  const opening = ids.has(OPENING_CARD_ID) ? OPENING_CARD_ID : cards[0]?.id
  const depths = breadthFirstDepths(cards, drawn, opening)
  const across = (card: FlowCard) => (direction === 'TB' ? card.position.x : card.position.y)
  // L'ouverture passe avant tout : une racine détachée posée plus haut ne la devance pas.
  const isOpening = (card: FlowCard) => (card.id === opening ? 0 : 1)
  return [...cards]
    .sort(
      (a, b) =>
        isOpening(a) - isOpening(b) ||
        (depths.get(a.id) ?? 0) - (depths.get(b.id) ?? 0) ||
        across(a) - across(b) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )
    .map((card) => card.id)
}

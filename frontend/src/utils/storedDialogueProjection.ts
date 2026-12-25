/** Document et layout du serveur, tels que le store les tient une fois ouverts. */
import type { Edge, Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import { documentToGraph } from './documentToGraph'
import { GRAPH_PARENT_TO_CHILD_CLEARANCE_Y, GRAPH_SIBLING_GAP_X } from './graphNodeLayout'
import { normalizeTestBars, normalizeTestBarsAfterLayout } from './graphNormalizers'
import { mergeIntentionalCycleIdsIntoLayout, readIntentionalCycleIdsFromLayout } from './layoutIntentionalCycles'
import { parseSceneSheet, type SceneSheet } from './sceneSheet'
import { mergeLayoutWithNodePositions, toPersistedLayout, toTextCardsWorkingLayout } from './syncDocLayout'
import { projectTextCardGraph, sortByPortOrder } from './textCardGraph'
import {
  calculateTextCardLayout,
  textCardChildPosition,
  textCardNodeSize,
  textCardsDirection,
  type TextCardLayoutDirection,
} from './textCardLayout'

/** La fiche de scène ne reste pas dans `document` : les exports en partent. */
export function splitScene(source: Record<string, unknown>): {
  document: Record<string, unknown>
  scene: SceneSheet | null
} {
  const { scene, ...document } = source
  return { document, scene: parseSceneSheet(scene) }
}

export function hasLayoutPositions(
  layout: { nodes?: Record<string, { x: number; y: number }> } | undefined,
): boolean {
  const nodes = layout?.nodes
  if (!nodes) return false
  return Object.values(nodes).some(
    (position) => typeof position?.x === 'number' && typeof position?.y === 'number',
  )
}

export function normalizeGraphForLoad(
  nodes: Node[],
  edges: Edge[],
  spacingMode: GraphState['layoutSpacingMode'],
  layoutPositions: { nodes?: Record<string, { x: number; y: number }> } | undefined,
  cardsDirection: TextCardLayoutDirection,
): { nodes: Node[]; edges: Edge[] } {
  const shouldAutoLayout = !hasLayoutPositions(layoutPositions)
  let normalized = normalizeTestBars(nodes, edges, shouldAutoLayout ? null : layoutPositions)
  if (shouldAutoLayout && normalized.nodes.length > 1) {
    normalized = normalizeTestBarsAfterLayout(
      calculateTextCardLayout(normalized.nodes, normalized.edges, { spacingMode }),
      normalized.edges,
    )
  } else if (!shouldAutoLayout) {
    normalized = {
      ...normalized,
      nodes: placeNodesBesideParents(normalized.nodes, normalized.edges, layoutPositions?.nodes, {
        direction: cardsDirection,
        spacingMode,
      }),
    }
  }
  return normalized
}

/**
 * Une carte sans position enregistrée (créée hors du canvas) se pose à côté de son parent déjà
 * placé, comme une génération l'y mettrait (`textCardChildPosition`, direction enregistrée). Le
 * canvas n'a pas de barre de test : une suite d'issue se pose à côté de sa carte. Une carte sans
 * parent placé se range à droite de l'ensemble, jamais à l'abscisse 0.
 */
function placeNodesBesideParents(
  nodes: Node[],
  edges: Edge[],
  stored: Record<string, { x: number; y: number }> | undefined,
  options: { direction: TextCardLayoutDirection; spacingMode: GraphState['layoutSpacingMode'] },
): Node[] {
  const { nodes: cards, edges: cardEdges } = projectTextCardGraph(nodes, edges)
  const isStored = (id: string) =>
    typeof stored?.[id]?.x === 'number' && typeof stored?.[id]?.y === 'number'
  const placed = new Set(cards.filter((card) => isStored(card.id)).map((card) => card.id))
  if (placed.size === cards.length) return nodes
  const byId = new Map(cards.map((card) => [card.id, card]))
  const outgoingOf = (source: Node): Edge[] =>
    sortByPortOrder(
      [source],
      cardEdges.filter((edge) => edge.source === source.id && byId.has(edge.target)),
    )
  let progressed = true
  while (progressed) {
    progressed = false
    for (const card of cards) {
      if (placed.has(card.id)) continue
      const parentEdge = cardEdges.find((edge) => edge.target === card.id && placed.has(edge.source))
      const parent = parentEdge && byId.get(parentEdge.source)
      if (!parent) continue
      const siblings = outgoingOf(parent)
      const position = textCardChildPosition({
        parent,
        siblingIndex: Math.max(0, siblings.findIndex((edge) => edge.target === card.id)),
        siblingHeights: siblings.map((edge) => textCardNodeSize(byId.get(edge.target)!).height),
        spacingMode: options.spacingMode,
        direction: options.direction,
      })
      byId.set(card.id, { ...card, position })
      placed.add(card.id)
      progressed = true
    }
  }
  const placedCards = cards.filter((card) => placed.has(card.id)).map((card) => byId.get(card.id)!)
  const right = Math.max(0, ...placedCards.map((card) => card.position.x + textCardNodeSize(card).width))
  let nextY = Math.min(0, ...placedCards.map((card) => card.position.y))
  for (const card of cards) {
    if (placed.has(card.id)) continue
    byId.set(card.id, { ...card, position: { x: right + GRAPH_SIBLING_GAP_X, y: nextY } })
    // Hauteur au palier « écrire » (A9, A10), jamais la mesure du DOM, qui suit le palier.
    nextY += textCardNodeSize(card).height + GRAPH_PARENT_TO_CHILD_CLEARANCE_Y
  }
  return nodes.map((node) => byId.get(node.id) ?? node)
}

/** Document et layout serveur projetés comme le graphe les tient (positions des cartes). */
export function projectStoredDialogue(
  doc: Record<string, unknown>,
  serverLayout: Record<string, unknown>,
  spacingMode: GraphState['layoutSpacingMode'],
): {
  nodes: Node[]
  edges: Edge[]
  layout: Record<string, unknown>
  layoutPositions: { nodes: Record<string, { x: number; y: number }> } | undefined
} {
  const layoutBlob = toTextCardsWorkingLayout(serverLayout)
  const layoutPositions = layoutBlob?.nodes
    ? { nodes: layoutBlob.nodes as Record<string, { x: number; y: number }> }
    : undefined
  const { nodes: projectedNodes, edges: projectedEdges } = documentToGraph(doc, layoutPositions)
  const normalized = normalizeGraphForLoad(
    projectedNodes,
    projectedEdges,
    spacingMode,
    layoutPositions,
    textCardsDirection(layoutBlob),
  )
  return {
    ...normalized,
    layout: mergeLayoutWithNodePositions(layoutBlob, normalized.nodes),
    layoutPositions,
  }
}

/** Layout lu au serveur, sous la forme que lui donnerait un enregistrement sans modification. */
export function storedLayoutAsPersisted(serverLayout: Record<string, unknown>): Record<string, unknown> {
  return toPersistedLayout(
    mergeIntentionalCycleIdsIntoLayout(
      toTextCardsWorkingLayout(serverLayout),
      readIntentionalCycleIdsFromLayout(serverLayout),
    ),
  )
}

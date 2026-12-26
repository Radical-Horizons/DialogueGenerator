/**
 * Graphe tel que les cartes de la scène le dessinent (story 20.8) : les barres de test restent dans
 * le store, dérivées de la réponse, mais le canvas ne voit que les cartes. Les liens d'issue y
 * partent de la réponse (`choice:<clé>:<issue>`) en gardant leur `id` de store : les supprimer
 * passe par le même `disconnectNodes`.
 */
import type { Edge, Node } from 'reactflow'
import { outcomePortId } from './choiceHandleIndex'
import { breadthFirstDepths } from './dagreLayout'
import { choiceHasNonemptyTest, isOpenTarget, type SlotChoice } from './graphChoiceLabels'
import { outcomeOfHandle, TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from './graphEdgeBuilders'
import { choiceKeyOf } from './stableChoiceId'
import { isTestBarId } from './syncDocLayout'
import { parseTestNodeId } from './testNodeSync'

/** Première réplique d'une scène (`OPENING_NODE_ID` de `scriptPath`, qui dépend de la disposition). */
export const OPENING_CARD_ID = 'START'

export function testBarIdOf(cardId: string, choiceIndex: number): string {
  return `test-node-${cardId}-choice-${choiceIndex}`
}

/** Carte à montrer pour un nœud du store : une barre de test renvoie à la carte de sa réponse. */
export function cardIdOf(nodeId: string, nodes: Node[]): string {
  if (!isTestBarId(nodeId)) return nodeId
  return parseTestNodeId(nodeId, nodes)?.dialogueNodeId ?? nodeId
}

const choicesOf = (node: Pick<Node, 'data'>): SlotChoice[] => {
  const choices = (node.data as { choices?: unknown } | undefined)?.choices
  return Array.isArray(choices) ? (choices as SlotChoice[]) : []
}

/** L'issue a-t-elle sa carte ? `END`, vide ou carte absente du graphe : elle reste à écrire. */
export function isOutcomeWritten(target: unknown, absentTargets: readonly string[] = []): boolean {
  return typeof target === 'string' && !isOpenTarget(target) && !absentTargets.includes(target)
}

const OUTCOME_FIELDS = TEST_RESULT_EDGE_CONFIG.map(({ field }) => field)
const PLAIN_FIELDS = ['targetNode'] as const

/** Champs qui portent la suite d'une réponse : ses 4 issues, ou sa cible sans test. */
const followUpFieldsOf = (choice: SlotChoice): ReadonlyArray<(typeof OUTCOME_FIELDS)[number] | 'targetNode'> =>
  choiceHasNonemptyTest(choice) ? OUTCOME_FIELDS : PLAIN_FIELDS

/** Suites des réponses d'une carte qui ne sont aucun nœud du graphe. */
export function absentOutcomeTargets(card: Pick<Node, 'data'>, nodeIds: ReadonlySet<string>): string[] {
  const absent: string[] = []
  for (const choice of choicesOf(card)) {
    if (!choice) continue
    for (const field of followUpFieldsOf(choice)) {
      const target = choice[field]
      if (typeof target === 'string' && !isOpenTarget(target) && !nodeIds.has(target)) absent.push(target)
    }
  }
  return absent
}

/**
 * Données d'une carte telles qu'on les envoie à la génération : une suite vers une carte disparue
 * s'affiche « À ÉCRIRE », le serveur doit donc la trouver vide.
 */
export function withoutAbsentOutcomes<T extends Pick<Node, 'data'>>(card: T, nodeIds: ReadonlySet<string>): T {
  const absent = absentOutcomeTargets(card, nodeIds)
  if (absent.length === 0) return card
  const choices = choicesOf(card).map((choice) => {
    if (!choice) return choice
    const kept = { ...choice }
    for (const field of followUpFieldsOf(choice)) {
      if (absent.includes(kept[field] ?? '')) delete kept[field]
    }
    return kept
  })
  return { ...card, data: { ...card.data, choices } }
}

/** Lien de store → lien dessiné : tant que la réponse ne change pas de port, c'est le même objet (20.2). */
const projectedEdgeCache = new WeakMap<Edge, Edge>()

export function projectTextCardGraph(nodes: Node[], edges: Edge[]): { nodes: Node[]; edges: Edge[] } {
  const barSources = new Map<string, { cardId: string; choiceKey: string; choice: SlotChoice }>()
  const cards = nodes.filter((node) => node.type !== 'testNode')
  for (const card of cards) {
    choicesOf(card).forEach((choice, index) => {
      if (!choice || !choiceHasNonemptyTest(choice)) return
      const choiceKey = choiceKeyOf(choice, index)
      const source = { cardId: card.id, choiceKey, choice }
      barSources.set(testBarIdOf(card.id, index), source)
      if (!barSources.has(`test:${choiceKey}`)) barSources.set(`test:${choiceKey}`, source)
    })
  }
  const projected: Edge[] = []
  for (const edge of edges) {
    if (isTestBarId(edge.target)) continue
    if (!isTestBarId(edge.source)) {
      projected.push(edge)
      continue
    }
    const source = barSources.get(edge.source)
    const outcome = outcomeOfHandle(edge.sourceHandle)
    // La réponse fait foi : un lien resté vers une ancienne cible n'est plus une issue.
    if (!source || !outcome || source.choice[outcome.field] !== edge.target || isOpenTarget(edge.target)) continue
    const sourceHandle = outcomePortId(source.choiceKey, outcome.handleId)
    const cached = projectedEdgeCache.get(edge)
    if (cached && cached.source === source.cardId && cached.sourceHandle === sourceHandle) {
      projected.push(cached)
      continue
    }
    const drawn = { ...edge, source: source.cardId, sourceHandle }
    projectedEdgeCache.set(edge, drawn)
    projected.push(drawn)
  }
  return { nodes: cards, edges: projected }
}

/**
 * Liens lointains des cartes : la cible n'est pas dans la colonne qui suit celle de la source
 * (renvoi, boucle, carte déjà atteinte plus haut). Critère de structure, jamais de fenêtre : le
 * rang est la distance à l'ouverture, celle que suit aussi la disposition des cartes.
 */
export function findFarEdgeIds(cards: ReadonlyArray<Pick<Node, 'id'>>, edges: Edge[]): Set<string> {
  const ids = new Set(cards.map((card) => card.id))
  const drawn = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
  const opening = ids.has(OPENING_CARD_ID) ? OPENING_CARD_ID : cards[0]?.id
  const depths = breadthFirstDepths(cards, drawn, opening)
  const far = new Set<string>()
  for (const edge of drawn) {
    if (depths.get(edge.target) !== (depths.get(edge.source) ?? 0) + 1) far.add(edge.id)
  }
  return far
}

/** Liens rangés dans l'ordre des ports de chaque carte : réponses, puis issues. */
export function sortByPortOrder(cards: Node[], edges: Edge[]): Edge[] {
  const rankOf = new Map<string, number>()
  for (const card of cards) {
    choicesOf(card).forEach((choice, index) => {
      const key = choiceKeyOf(choice, index)
      const base = index * (TEST_RESULT_EDGE_CONFIG.length + 1)
      rankOf.set(`${card.id}|choice:${key}`, base)
      TEST_RESULT_EDGE_CONFIG.forEach(({ handleId }, outcome) =>
        rankOf.set(`${card.id}|${outcomePortId(key, handleId)}`, base + outcome + 1)
      )
    })
  }
  const cardRank = new Map(cards.map((card, index) => [card.id, index]))
  const portRank = (edge: Edge) =>
    rankOf.get(`${edge.source}|${edge.sourceHandle ?? ''}`) ?? Number.MAX_SAFE_INTEGER
  return edges
    .map((edge, index) => ({ edge, index }))
    .sort(
      (a, b) =>
        (cardRank.get(a.edge.source) ?? 0) - (cardRank.get(b.edge.source) ?? 0) ||
        portRank(a.edge) - portRank(b.edge) ||
        a.index - b.index
    )
    .map(({ edge }) => edge)
}

/** Issues par lesquelles on arrive à chaque carte depuis la colonne d'avant (palier « lire »). */
export function incomingOutcomesByCard(
  edges: Edge[],
  farEdgeIds: ReadonlySet<string>
): Map<string, TestOutcomeHandle[]> {
  const found = new Map<string, Set<TestOutcomeHandle>>()
  for (const edge of edges) {
    const outcome = farEdgeIds.has(edge.id) ? undefined : outcomeOfHandle(edge.sourceHandle)
    if (!outcome) continue
    const outcomes = found.get(edge.target) ?? new Set<TestOutcomeHandle>()
    outcomes.add(outcome.handleId)
    found.set(edge.target, outcomes)
  }
  return new Map(
    [...found].map(([id, outcomes]) => [
      id,
      TEST_RESULT_EDGE_CONFIG.map(({ handleId }) => handleId).filter((handleId) => outcomes.has(handleId)),
    ])
  )
}

export const GUTTER_EDGE_TYPE = 'gutter'

/** Bout d'un lien lointain : sa cible, et sa place parmi les bouts de la même carte. */
export interface GutterEnd {
  title: string
  /** Ports des liens lointains de la carte, dans leur ordre (vide : « SUITE → »). */
  ports: string[]
  index: number
}

export function gutterEnds(
  cards: Node[],
  edges: Edge[],
  farEdgeIds: ReadonlySet<string>,
  labelOf: (card: Node) => string
): Array<[edgeId: string, end: GutterEnd]> {
  const far = edges.filter((edge) => farEdgeIds.has(edge.id))
  if (far.length === 0) return []
  const byId = new Map(cards.map((card) => [card.id, card]))
  const bySource = new Map<string, Edge[]>()
  // Refait à chaque touche : seules les cartes d'où part un lien lointain ont des ports à ranger.
  const sources = new Set(far.map((edge) => edge.source))
  for (const edge of sortByPortOrder(cards.filter((card) => sources.has(card.id)), far)) {
    bySource.set(edge.source, [...(bySource.get(edge.source) ?? []), edge])
  }
  return [...bySource.values()].flatMap((siblings) => {
    const ports = siblings.map((edge) => edge.sourceHandle ?? '')
    return siblings.map((edge, index): [string, GutterEnd] => {
      const target = byId.get(edge.target)
      return [edge.id, { title: target ? labelOf(target) : edge.target, ports, index }]
    })
  })
}

/** Liens lointains passés en bouts courts ; les autres gardent leur référence. */
export function toGutterEdges(edges: Edge[], ends: ReadonlyMap<string, GutterEnd>): Edge[] {
  if (ends.size === 0) return edges
  return edges.map((edge) => {
    const gutter = ends.get(edge.id)
    return gutter
      ? { ...edge, type: GUTTER_EDGE_TYPE, ariaLabel: `Lien vers ${gutter.title}`, data: { ...edge.data, gutter } }
      : edge
  })
}

/**
 * Ordonnées des bouts d'une carte, dans l'ordre de ses ports : chacun à la hauteur du sien, poussé
 * sous le précédent quand deux ports sont trop proches (les 4 issues d'un palier réduit).
 */
export function spreadGutterLabels(portYs: readonly number[], rowHeight: number): number[] {
  const spread: number[] = []
  for (const y of portYs) {
    const previous = spread[spread.length - 1]
    spread.push(previous === undefined ? y : Math.max(y, previous + rowHeight))
  }
  return spread
}

/**
 * Réponse de génération posée dans le graphe : cartes créées, liens tirés, disposition reprise si
 * l'ensemble resterait illisible. Calcul pur : l'appelant écrit le résultat en une seule étape. Le lien
 * de la parente à la réplique est la responsabilité du front, que le serveur le propose ou non.
 */
import type { Node } from 'reactflow'
import type { Choice } from '../types/dialogueNode'
import { choiceHasNonemptyTest } from './graphChoiceLabels'
import { isConnectionAllowed } from './graphConnectionRules'
import { linkNodes, outcomeHandleOfConnection, type GraphLink, type LinkedGraph } from './graphLinks'
import { normalizeTestBars, normalizeTestBarsAfterLayout } from './graphNormalizers'
import { deriveAutoDisplayName, nodeHasStructuralDisplayName } from './nodeTargetLabel'
import { mergeLayoutWithNodePositions } from './syncDocLayout'
import type { StoredNodePositions } from './testNodeSync'
import {
  estimateTextCardHeight,
  relayoutTextCards,
  textCardChildPosition,
  textCardsDirection,
  type GraphLayoutSpacingMode,
} from './textCardLayout'

export interface ReceivedNode {
  id: string
  [key: string]: unknown
}

interface SuggestedConnection {
  from?: string
  to?: string
  /** Noms Pydantic, quand l'API ne rend pas l'alias. */
  from_node?: string
  to_node?: string
  via_choice_index?: number | null
  connection_type?: string
}

export interface ReceivedAnswer {
  nodes?: ReceivedNode[] | null
  node?: ReceivedNode | null
  suggested_connections?: SuggestedConnection[]
}

export interface ReplyTarget {
  parent: Node
  /** Réponse visée ; `null` : la suite de la réplique, ou toutes ses réponses. */
  choiceIndex: number | null
  /** Toutes les réponses d'un coup : chaque réplique reçue prend la sienne. */
  allChoices: boolean
}

export interface SceneDisplay {
  layout: Record<string, unknown> | null
  spacingMode: GraphLayoutSpacingMode
  /** Palier « technique », dont les cartes sont plus hautes. */
  technical: boolean
}

interface PlannedReply {
  node: ReceivedNode
  choiceIndex: number
}

const choicesOf = (node: Node): Choice[] => (Array.isArray(node.data?.choices) ? node.data.choices : [])

export function receivedNodesOf({ nodes, node }: ReceivedAnswer): ReceivedNode[] {
  if (nodes?.length) return nodes
  return node ? [node] : []
}

const targetOf = (connection: SuggestedConnection): string => connection.to ?? connection.to_node ?? ''

/** Répliques à créer ; hors lot, seules celles que le serveur relie à une réponse, s'il en relie. */
function plannedReplies(answer: ReceivedAnswer, { allChoices }: ReplyTarget): PlannedReply[] {
  const received = receivedNodesOf(answer)
  const byChoice = new Map<number, ReceivedNode>()
  if (!allChoices) {
    for (const connection of answer.suggested_connections ?? []) {
      const node = received.find(({ id }) => id === targetOf(connection))
      // Pydantic sérialise None en null : seul un entier désigne un choix.
      if (node && typeof connection.via_choice_index === 'number') byChoice.set(connection.via_choice_index, node)
    }
  }
  if (byChoice.size === 0) return received.map((node, choiceIndex) => ({ node, choiceIndex }))
  return [...byChoice].sort(([a], [b]) => a - b).map(([choiceIndex, node]) => ({ node, choiceIndex }))
}

/** Une réplique seule attend « Garder » ou « Rejeter » ; plusieurs arrivent gardées. */
function cardsOf(
  replies: PlannedReply[],
  { parent, choiceIndex, allChoices }: ReplyTarget,
  nodes: Node[],
  { layout, spacingMode }: SceneDisplay,
  note: Record<string, unknown>,
): Node[] {
  const contents: ReceivedNode[] = replies.map(({ node }) => ({
    ...node,
    status: replies.length === 1 ? 'pending' : 'accepted',
    ...note,
  }))
  const heights = contents.map((data) => estimateTextCardHeight({ data }))
  /** Rang de la réponse visée parmi ses sœurs ; `null` : la réplique n'a pour sœurs que ce qui arrive avec elle. */
  const rank = !allChoices && choicesOf(parent).length > 0 ? choiceIndex : null
  const rowHeights = (index: number) =>
    choicesOf(parent).map((choice, i) => {
      const sister = i === rank ? undefined : nodes.find(({ id }) => id === choice?.targetNode)
      return sister ? estimateTextCardHeight(sister) : heights[index]
    })
  return contents.map((data, index) => ({
    id: data.id,
    type: 'dialogueNode',
    position: textCardChildPosition({
      parent,
      siblingIndex: rank ?? index,
      siblingHeights: rank === null ? heights : rowHeights(index),
      spacingMode,
      direction: textCardsDirection(layout),
    }),
    data: nodeHasStructuralDisplayName(data as Record<string, unknown>)
      ? data
      : { ...data, displayName: deriveAutoDisplayName({ id: data.id, data }) },
  }))
}

/** Un choix testé n'a pas de fil direct : ses issues pendent à la barre de test. */
function writesTestOutcomes({ parent, choiceIndex }: ReplyTarget): boolean {
  const choice = choiceIndex === null ? undefined : choicesOf(parent)[choiceIndex]
  return choice !== undefined && choiceHasNonemptyTest(choice)
}

/** Liens du serveur, puis celui de la parente, qu'il le propose ou non. */
function linksOf(answer: ReceivedAnswer, replies: PlannedReply[], target: ReplyTarget): GraphLink[] {
  const { parent, choiceIndex, allChoices } = target
  const links: GraphLink[] = []
  const add = (link: GraphLink) => {
    const known = links.some(
      (other) =>
        other.sourceId === link.sourceId &&
        other.targetId === link.targetId &&
        other.connectionType === link.connectionType &&
        other.choiceIndex === link.choiceIndex,
    )
    if (!known && isConnectionAllowed(link.sourceId, link.targetId)) links.push(link)
  }

  const suggestions = answer.suggested_connections ?? []
  for (const connection of suggestions) {
    const { connection_type: connectionType = 'default', via_choice_index: rank } = connection
    const fromParent = connectionType === 'choice' || connectionType === 'nextNode'
    const index = typeof rank === 'number' ? rank : undefined
    if (connectionType === 'choice' && index === undefined) continue
    add({
      sourceId: fromParent ? parent.id : (connection.from ?? connection.from_node ?? ''),
      targetId: targetOf(connection),
      choiceIndex: index,
      connectionType,
      sourceHandle: outcomeHandleOfConnection(connectionType),
    })
  }

  if (writesTestOutcomes(target) || replies.length === 0) return links
  const first = replies[0].node.id
  const choiceCount = choicesOf(parent).length
  if (choiceIndex !== null) {
    add({ sourceId: parent.id, targetId: first, choiceIndex, connectionType: 'choice' })
  } else if (allChoices && choiceCount > 0 && suggestions.length === 0) {
    for (const reply of replies.slice(0, choiceCount)) {
      add({ sourceId: parent.id, targetId: reply.node.id, choiceIndex: reply.choiceIndex, connectionType: 'choice' })
    }
  } else if (choiceCount === 0) {
    add({ sourceId: parent.id, targetId: first, connectionType: 'nextNode' })
  }
  return links
}

/** Cartes redisposées sans que la parente bouge : l'auteur garde ses repères. */
function relayoutAround(parent: Node, { nodes, edges }: LinkedGraph, display: SceneDisplay): LinkedGraph {
  const laidOut = relayoutTextCards(nodes, edges, display.layout, display)
  const moved = laidOut.find(({ id }) => id === parent.id)?.position ?? parent.position
  const shift = { x: parent.position.x - moved.x, y: parent.position.y - moved.y }
  return normalizeTestBarsAfterLayout(
    laidOut.map((node) => ({
      ...node,
      position: { x: node.position.x + shift.x, y: node.position.y + shift.y },
    })),
    edges,
  )
}

/** Le graphe une fois la réponse posée, et les répliques créées dans l'ordre de leurs réponses. */
export function placeReplies(
  { nodes, edges }: LinkedGraph,
  answer: ReceivedAnswer,
  target: ReplyTarget,
  display: SceneDisplay,
  /** Champs notés sur chaque réplique créée : consigne, contexte du GDD. */
  note: Record<string, unknown>,
): LinkedGraph & { nodeIds: string[] } {
  const replies = plannedReplies(answer, target)
  const linked = linksOf(answer, replies, target).reduce<LinkedGraph>(
    (graph, link) => linkNodes(graph, link) ?? graph,
    { nodes: [...nodes, ...cardsOf(replies, target, nodes, display, note)], edges },
  )
  const shown: { nodes?: StoredNodePositions } = mergeLayoutWithNodePositions(display.layout, linked.nodes)
  const graph = normalizeTestBars(linked.nodes, linked.edges, shown)
  // Une issue seule se poserait sur la barre de test ou sur ses sœurs déjà écrites.
  const crowded =
    replies.length > 1 ||
    target.allChoices ||
    writesTestOutcomes(target) ||
    graph.edges.filter((edge) => edge.source === target.parent.id).length > 1
  return {
    ...(crowded ? relayoutAround(target.parent, graph, display) : graph),
    nodeIds: replies.map(({ node }) => node.id),
  }
}

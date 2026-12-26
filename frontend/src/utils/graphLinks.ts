/**
 * Ce que le graphe devient quand un lien est posé ou retiré, sans toucher au store. Une issue de test
 * part de la barre dérivée de sa réponse : c'est la réponse qui s'écrit, la barre et ses fils suivent.
 */
import type { Edge, Node } from 'reactflow'
import type { Choice } from '../types/dialogueNode'
import type { TestNodeParentInfo } from '../types/testNode'
import { choiceHasNonemptyTest } from './graphChoiceLabels'
import { buildChoiceEdge, edgeStrokeFromSource, outcomeOfHandle } from './graphEdgeBuilders'
import {
  getParentChoiceForTestNode,
  syncTestNodeFromChoice,
  TEST_HANDLE_TO_CHOICE_FIELD,
} from './testNodeSync'

export interface LinkedGraph {
  nodes: Node[]
  edges: Edge[]
}

export interface GraphLink {
  sourceId: string
  targetId: string
  /** Réponse d'où part le lien ; absente pour une issue ou une suite. */
  choiceIndex?: number
  connectionType: string
  /** Port de départ, s'il ne se déduit pas de la réponse. */
  sourceHandle?: string
}

/** Port de l'issue que nomme un type de lien (`test-success` ou `success`). */
export function outcomeHandleOfConnection(connectionType: string): string | undefined {
  return connectionType.startsWith('test-')
    ? connectionType.replace('test-', '')
    : outcomeOfHandle(connectionType)?.handleId
}

const choicesOf = (node: Node | undefined): Choice[] => (node?.data?.choices ?? []) as Choice[]

const replaceNode = (nodes: Node[], node: Node, next: Node): Node[] =>
  nodes.map((current) => (current === node ? next : current))

const withData = (node: Node, patch: Record<string, unknown>): Node => ({ ...node, data: { ...node.data, ...patch } })

const withChoiceAt = (node: Node, index: number, write: (choice: Choice) => Choice): Node =>
  withData(node, { choices: choicesOf(node).map((choice, i) => (i === index ? write(choice) : choice)) })

function edgeOf(link: GraphLink, source: Node | undefined): Edge {
  const { sourceId, targetId, choiceIndex, connectionType, sourceHandle } = link
  if (choiceIndex !== undefined && !sourceHandle) {
    const choice = choicesOf(source)[choiceIndex]
    return buildChoiceEdge({ sourceId, targetId, choiceIndex, choiceText: choice?.text, choiceId: choice?.choiceId })
  }
  const stroke = edgeStrokeFromSource({ sourceHandle, connectionType })
  return {
    id: sourceHandle ? `${sourceId}-${sourceHandle}-${targetId}` : `${sourceId}->${targetId}`,
    source: sourceId,
    target: targetId,
    ...(sourceHandle && { sourceHandle }),
    type: 'smoothstep',
    ...(connectionType === 'nextNode' ? { label: 'Suivant' } : {}),
    ...(stroke && { style: { stroke } }),
    data: { edgeType: connectionType, choiceIndex },
  }
}

/** Écrit la réponse testée, puis recale sa barre et ses fils. */
function writeTestedChoice(
  { nodes, edges }: LinkedGraph,
  barId: string,
  { dialogueNode, dialogueNodeId, choiceIndex }: TestNodeParentInfo,
  write: (choice: Choice) => Choice,
): LinkedGraph {
  const parent = withChoiceAt(dialogueNode, choiceIndex, write)
  const choices = choicesOf(parent)
  const written = replaceNode(nodes, dialogueNode, parent)
  const bar = nodes.find((node) => node.id === barId) ?? null
  const synced = syncTestNodeFromChoice(
    choices[choiceIndex],
    choiceIndex,
    dialogueNodeId,
    parent,
    bar,
    edges,
    written,
    choices,
  )
  return {
    nodes: bar && synced.testNode ? replaceNode(written, bar, synced.testNode) : written,
    edges: synced.edges,
  }
}

/** Relier la réponse retire sa fin voulue (story 20.8 lot B) : elle a une suite. */
function linkedChoice(choice: Choice, targetId: string): Choice {
  const { intendedEnd: _end, ...rest } = choice as Choice & { intendedEnd?: unknown }
  void _end
  return { ...rest, targetNode: targetId }
}

/** Le graphe une fois le lien posé ; `null` s'il l'était déjà. Une réponse garde son fil, qui change de cible. */
export function linkNodes({ nodes, edges }: LinkedGraph, link: GraphLink): LinkedGraph | null {
  const { sourceId, targetId, choiceIndex, connectionType, sourceHandle } = link
  const source = nodes.find((node) => node.id === sourceId)
  const edge = edgeOf(link, source)
  const isChoice = choiceIndex !== undefined && !sourceHandle
  if (!isChoice && edges.some(({ id }) => id === edge.id)) return null
  const linked = { nodes: [...nodes], edges: [...edges.filter(({ id }) => id !== edge.id), edge] }
  if (!source) return linked

  const outcomeField = sourceHandle && TEST_HANDLE_TO_CHOICE_FIELD[sourceHandle]
  if (outcomeField) {
    const parent = getParentChoiceForTestNode(sourceId, nodes)
    return parent
      ? writeTestedChoice(linked, sourceId, parent, (choice) => ({ ...choice, [outcomeField]: targetId }))
      : linked
  }
  if (choiceIndex !== undefined) {
    const choice = choicesOf(source)[choiceIndex]
    // Un choix testé n'a pas de cible : ses issues pendent à la barre de test.
    if (!choice || targetId.startsWith('test-node-') || choiceHasNonemptyTest(choice)) return linked
    return {
      ...linked,
      nodes: replaceNode(nodes, source, withChoiceAt(source, choiceIndex, (c) => linkedChoice(c, targetId))),
    }
  }
  if (connectionType !== 'nextNode') return linked
  // Un nœud n'a qu'une suite : l'ancienne arête partirait sinon vers un nœud
  // que le document ne référence plus.
  const isPrevious = (e: Edge) =>
    e.source === sourceId && !e.sourceHandle && e.target !== targetId && e.target === source.data?.nextNode
  return {
    nodes: replaceNode(nodes, source, withData(source, { nextNode: targetId })),
    edges: linked.edges.filter((e) => !isPrevious(e)),
  }
}

/** Le graphe une fois le fil retiré ; ce qu'il portait (issue, réponse ou suite) redevient sans cible. */
export function unlinkEdge(graph: LinkedGraph, edge: Edge): LinkedGraph {
  const { nodes } = graph
  const edges = graph.edges.filter(({ id }) => id !== edge.id)
  const outcomeField = edge.sourceHandle && TEST_HANDLE_TO_CHOICE_FIELD[edge.sourceHandle]
  const parent = outcomeField ? getParentChoiceForTestNode(edge.source, nodes) : null
  if (outcomeField && parent) {
    return writeTestedChoice({ nodes, edges }, edge.source, parent, (choice) => {
      const { [outcomeField]: _target, ...rest } = choice as Choice & Record<string, unknown>
      void _target
      return rest as unknown as Choice
    })
  }
  const source = nodes.find((node) => node.id === edge.source)
  if (!source) return { nodes, edges }
  const { edgeType, choiceIndex } = (edge.data ?? {}) as { edgeType?: string; choiceIndex?: number }
  if (edgeType === 'choice' && choiceIndex !== undefined && choicesOf(source)[choiceIndex]) {
    const opened = withChoiceAt(source, choiceIndex, (choice) => ({ ...choice, targetNode: undefined }))
    return { nodes: replaceNode(nodes, source, opened), edges }
  }
  if (edgeType === 'nextNode' || edge.label === 'Suivant') {
    return { nodes: replaceNode(nodes, source, withData(source, { nextNode: '' })), edges }
  }
  return { nodes, edges }
}

/** Fils redonnés à la couleur de leur genre ; `null` si tous l'ont déjà. */
export function withDerivedEdgeColors(edges: Edge[]): Edge[] | null {
  let changed = false
  const colored = edges.map((edge) => {
    const stroke = edgeStrokeFromSource({
      sourceHandle: edge.sourceHandle ?? undefined,
      connectionType: (edge.data as { edgeType?: string } | undefined)?.edgeType,
      edgeLabel: typeof edge.label === 'string' ? edge.label : undefined,
    })
    if (!stroke || edge.style?.stroke === stroke) return edge
    changed = true
    return { ...edge, style: { ...edge.style, stroke } }
  })
  return changed ? colored : null
}

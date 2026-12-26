/** Ce que devient le graphe quand un nœud change : le document, source de vérité, est édité puis reprojeté. */
import type { Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import { applyLinearNextNodeFromGraphEdges } from './graphConnectionFields'
import { sameValue } from './graphNodeDiff'
import { reprojectDocument } from './reprojectDocument'
import { getParentChoiceForTestNode, syncChoiceFromTestNode } from './testNodeSync'

/** `null` si la réponse que porte la barre de test n'est pas trouvée. */
function updateTestNode(
  nodeId: string,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> | null {
  const node = state.nodes.find((n) => n.id === nodeId)
  if (!node) return null

  const doc = JSON.parse(JSON.stringify(state.document)) as Record<string, unknown>
  const nodesArray = (doc.nodes as Record<string, unknown>[]) ?? []
  const parent = getParentChoiceForTestNode(nodeId, state.nodes)
  if (!parent) {
    return null
  }

  const updatedTestNode = { ...node, ...updates } as Node
  const updatedChoice = syncChoiceFromTestNode(
    updatedTestNode,
    parent.dialogueNodeId,
    parent.choiceIndex,
    parent.choice
  )
  const docNode = nodesArray.find(
    (n: Record<string, unknown>) => n.id === parent.dialogueNodeId
  ) as Record<string, unknown> | undefined
  if (!docNode || !Array.isArray(docNode.choices)) return null

  const choices = docNode.choices as Record<string, unknown>[]
  if (parent.choiceIndex < choices.length) {
    choices[parent.choiceIndex] = updatedChoice as unknown as Record<string, unknown>
  }

  return reprojectDocument(doc, state)
}

/** `null` si le nœud n'est pas dans le document. */
function updateDialogueNode(
  nodeId: string,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> | null {
  const doc = JSON.parse(JSON.stringify(state.document)) as Record<string, unknown>
  const nodesArray = (doc.nodes as Record<string, unknown>[]) ?? []
  const docNode = nodesArray.find(
    (n: Record<string, unknown>) => n.id === nodeId
  ) as Record<string, unknown> | undefined
  if (!docNode) return null

  const data = updates.data as Record<string, unknown> | undefined
  if (data) {
    const before = (state.nodes.find((n) => n.id === nodeId)?.data ?? {}) as Record<string, unknown>
    for (const [field, value] of Object.entries(data)) {
      // `id` : identité du nœud, jamais une donnée ; `undefined` : champ que l'appelant ne porte pas.
      if (field === 'id' || value === undefined || sameValue(before[field], value)) continue
      docNode[field] = value
    }
  }

  const docChoices = docNode.choices as unknown[] | undefined
  if (Array.isArray(docChoices) && docChoices.length === 0) {
    const aligned = applyLinearNextNodeFromGraphEdges(
      nodeId,
      docNode as Record<string, unknown>,
      state.edges
    )
    const next = aligned.nextNode
    if (typeof next === 'string' && next.trim() !== '') {
      docNode.nextNode = next
    }
  }

  return reprojectDocument(doc, state)
}

export function computeNodeUpdate(
  node: Node,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> {
  const patch =
    node.type === 'testNode'
      ? updateTestNode(node.id, updates, state)
      : updateDialogueNode(node.id, updates, state)
  return patch ?? {}
}

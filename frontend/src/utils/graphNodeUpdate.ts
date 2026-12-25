/**
 * Ce que devient le graphe quand un nœud change : avec un document (source de vérité), on l'édite
 * puis on le reprojette ; sans document, on édite les nœuds et on resynchronise les barres de test.
 */
import type { Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import type { Choice } from '../types/dialogueNode'
import { applyLinearNextNodeFromGraphEdges } from './graphConnectionFields'
import { truncateChoiceLabel } from './graphEdgeBuilders'
import { reprojectDocument } from './reprojectDocument'
import {
  getParentChoiceForTestNode,
  repositionTestNodesUnderDialogue,
  syncChoiceFromTestNode,
  syncTestNodeFromChoice,
} from './testNodeSync'

/**
 * Traite la mise à jour d'un TestNode en mode document SoT.
 * Retourne le nouvel état partiel ou null si le parent n'est pas trouvé.
 */
function updateTestNodeInDocumentSoT(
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

/**
 * Traite la mise à jour d'un DialogueNode en mode document SoT.
 * Retourne le nouvel état partiel ou null si le nœud n'est pas trouvé.
 */
function updateDialogueNodeInDocumentSoT(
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
    if (data.title !== undefined) docNode.title = data.title
    if (data.displayName !== undefined) docNode.displayName = data.displayName
    if (data.label !== undefined) docNode.label = data.label
    if (data.line !== undefined) docNode.line = data.line
    if (data.speaker !== undefined) docNode.speaker = data.speaker
    if (data.nextNode !== undefined) docNode.nextNode = data.nextNode
    if (data.choices !== undefined) docNode.choices = data.choices
    if (data.visibilityConditions !== undefined) docNode.visibilityConditions = data.visibilityConditions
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

/**
 * Met à jour un TestNode directement (mode sans document SoT).
 * Synchronise le choix parent depuis le TestNode, puis le TestNode depuis le choix.
 */
function updateTestNodeDirectly(
  nodeId: string,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> | typeof state {
  const node = state.nodes.find((n) => n.id === nodeId)
  if (!node) return state

  const parent = getParentChoiceForTestNode(nodeId, state.nodes)
  if (!parent) return state

  const updatedTestNode = { ...node, ...updates } as Node
  const updatedChoice = syncChoiceFromTestNode(
    updatedTestNode,
    parent.dialogueNodeId,
    parent.choiceIndex,
    parent.choice
  )

  const updatedDialogueNode = {
    ...parent.dialogueNode,
    data: {
      ...parent.dialogueNode.data,
      choices: (parent.dialogueNode.data.choices as Choice[]).map((choice, idx) =>
        idx === parent.choiceIndex ? updatedChoice : choice
      ),
    },
  }

  const newNodes = state.nodes.map((n) =>
    n.id === parent.dialogueNodeId ? updatedDialogueNode : n
  )

  const syncResult = syncTestNodeFromChoice(
    updatedChoice,
    parent.choiceIndex,
    parent.dialogueNodeId,
    updatedDialogueNode,
    updatedTestNode,
    state.edges,
    newNodes,
    (updatedDialogueNode.data.choices || []) as Choice[]
  )

  let finalNodes = newNodes
  if (syncResult.testNode) {
    finalNodes = finalNodes.map((n) => (n.id === nodeId ? syncResult.testNode! : n))
  } else {
    finalNodes = finalNodes.filter((n) => n.id !== nodeId)
  }

  return {
    nodes: finalNodes,
    edges: syncResult.edges,
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: finalNodes.length,
      edge_count: syncResult.edges.length,
    },
  }
}

/**
 * Met à jour un DialogueNode directement (mode sans document SoT).
 * Synchronise les TestBars selon les changements de choix.
 */
export function updateDialogueNodeDirectly(
  nodeId: string,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> {
  const updatedNodes = state.nodes.map((node) =>
    node.id === nodeId ? { ...node, ...updates } : node
  )

  const updatedNode = updatedNodes.find((n) => n.id === nodeId)
  if (!updatedNode || updatedNode.type !== 'dialogueNode') {
    return { nodes: updatedNodes }
  }

  const updatedData = updatedNode.data as { choices?: Choice[]; [key: string]: unknown }
  const choices = updatedData?.choices || []

  const newNodes = [...updatedNodes]
  const testNodeIdsForThisDialogue = choices.map(
    (_, idx) => `test-node-${nodeId}-choice-${idx}`
  )
  let newEdges = state.edges.filter((e) => !testNodeIdsForThisDialogue.includes(e.source))

  choices.forEach((choice: Choice, choiceIndex: number) => {
    const currentDialogueNode = newNodes.find((n) => n.id === nodeId)
    if (!currentDialogueNode || currentDialogueNode.type !== 'dialogueNode') return

    const currentChoices = (currentDialogueNode.data.choices || []) as Choice[]
    const currentChoice = currentChoices[choiceIndex] || choice

    const testNodeId = `test-node-${nodeId}-choice-${choiceIndex}`
    const existingTestNode = newNodes.find((n) => n.id === testNodeId)

    const syncResult = syncTestNodeFromChoice(
      currentChoice,
      choiceIndex,
      nodeId,
      currentDialogueNode,
      existingTestNode || null,
      newEdges,
      newNodes,
      currentChoices
    )

    if (syncResult.testNode) {
      const testNodeIndex = newNodes.findIndex((n) => n.id === testNodeId)
      if (testNodeIndex !== -1) {
        newNodes[testNodeIndex] = syncResult.testNode
      } else {
        newNodes.push(syncResult.testNode)
      }
    } else {
      const testNodeIndex = newNodes.findIndex((n) => n.id === testNodeId)
      if (testNodeIndex !== -1) {
        newNodes.splice(testNodeIndex, 1)
      }
    }

    newEdges = syncResult.edges

    if (currentChoice.test) {
      const stableHandle = (currentChoice as Choice & { choiceId?: string }).choiceId
        ? `choice:${(currentChoice as Choice & { choiceId?: string }).choiceId}`
        : `choice-${choiceIndex}`
      const directEdgeIndex = newEdges.findIndex(
        (e) =>
          e.source === nodeId &&
          e.target === currentChoice.targetNode &&
          e.sourceHandle === stableHandle
      )
      if (directEdgeIndex !== -1) {
        newEdges.splice(directEdgeIndex, 1)
      }

      if (currentChoice.targetNode) {
        const dialogueNodeIndex = newNodes.findIndex((n) => n.id === nodeId)
        if (dialogueNodeIndex !== -1) {
          const updatedDialogueNode = newNodes[dialogueNodeIndex]
          const updatedChoices = (updatedDialogueNode.data.choices as Choice[]).map((c, idx) =>
            idx === choiceIndex ? { ...c, targetNode: undefined } : c
          )
          newNodes[dialogueNodeIndex] = {
            ...updatedDialogueNode,
            data: { ...updatedDialogueNode.data, choices: updatedChoices },
          }
        }
      }
    }
  })

  // Sans layout pour trancher, une barre apparue ou disparue réaligne le groupe ; sinon
  // chaque barre garde sa position (déplacement manuel).
  const barIdsOf = (list: Node[]) =>
    list
      .filter((n) => n.type === 'testNode' && n.id.startsWith(`test-node-${nodeId}-choice-`))
      .map((n) => n.id)
      .sort()
      .join('|')
  const dialogueNodeForBars = newNodes.find((n) => n.id === nodeId)
  if (dialogueNodeForBars && barIdsOf(state.nodes) !== barIdsOf(newNodes)) {
    const bars = new Map(
      newNodes
        .filter((n) => n.type === 'testNode' && n.id.startsWith(`test-node-${nodeId}-choice-`))
        .map((n) => [n.id, n] as const)
    )
    repositionTestNodesUnderDialogue(
      dialogueNodeForBars,
      (dialogueNodeForBars.data.choices || []) as Choice[],
      bars
    )
    for (let i = 0; i < newNodes.length; i++) {
      const moved = bars.get(newNodes[i].id)
      if (moved) newNodes[i] = moved
    }
  }

  // Mettre à jour le label des edges choix → targetNode si le texte du choix change
  const dialogueNodeAfter = newNodes.find((n) => n.id === nodeId)
  if (dialogueNodeAfter?.type === 'dialogueNode' && dialogueNodeAfter.data?.choices) {
    const choicesAfter = dialogueNodeAfter.data.choices as Choice[]
    newEdges = newEdges.map((e) => {
      if (
        e.source === nodeId &&
        (e.sourceHandle?.startsWith('choice:') || e.sourceHandle?.startsWith('choice-'))
      ) {
        const idx = e.sourceHandle.startsWith('choice:')
          ? (choicesAfter as (Choice & { choiceId?: string })[]).findIndex(
              (c, i) => (c?.choiceId ?? `__idx_${i}`) === e.sourceHandle!.slice(7)
            )
          : parseInt(e.sourceHandle.replace('choice-', ''), 10)
        const choice = choicesAfter[idx]
        if (choice?.targetNode && !choice?.test) {
          const newLabel = truncateChoiceLabel(choice.text, idx)
          if (e.label !== newLabel) return { ...e, label: newLabel }
        }
      }
      return e
    })
  }

  // Stabiliser les références d'edges pour éviter le clignotement des étiquettes
  const stabilizedEdges = newEdges.map((e) => {
    const existing = state.edges.find((s) => s.id === e.id)
    if (
      existing &&
      existing.source === e.source &&
      existing.target === e.target &&
      existing.sourceHandle === e.sourceHandle &&
      existing.label === e.label
    ) {
      return existing
    }
    return e
  })

  const edgesToReturn =
    stabilizedEdges.length === state.edges.length &&
    stabilizedEdges.every((e, i) => e === state.edges[i])
      ? state.edges
      : stabilizedEdges

  return {
    nodes: newNodes,
    edges: edgesToReturn,
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: newNodes.length,
      edge_count: edgesToReturn.length,
    },
  }
}

export function computeNodeUpdate(
  node: Node,
  updates: Partial<Node>,
  state: GraphState
): Partial<GraphState> {
  if (state.document != null && state.layout != null) {
    const result =
      node.type === 'testNode'
        ? updateTestNodeInDocumentSoT(node.id, updates, state)
        : updateDialogueNodeInDocumentSoT(node.id, updates, state)
    return result ?? {}
  }
  if (node.type === 'testNode') {
    const result = updateTestNodeDirectly(node.id, updates, state)
    return result === state ? {} : result
  }
  return updateDialogueNodeDirectly(node.id, updates, state)
}

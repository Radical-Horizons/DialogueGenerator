import type { GraphState } from '../store/types/graphState'
import type { Choice } from '../types/dialogueNode'
import { pruneGraphValidationDiagnostics } from './pruneGraphValidationDiagnostics'
import { getParentChoiceForTestNode } from './testNodeSync'

/** Retirer une barre de test retire le test de sa réponse et ses 4 issues. */
export function withoutTestNode(nodeId: string, state: GraphState): Partial<GraphState> {
  const parent = getParentChoiceForTestNode(nodeId, state.nodes)

  let newNodes: typeof state.nodes
  let newEdges: typeof state.edges

  if (parent) {
    const updatedChoices = (parent.dialogueNode.data.choices as Choice[]).map(
      (choice, idx) => {
        if (idx === parent.choiceIndex) {
          const {
            test: removedTest,
            testCriticalFailureNode: removedCriticalFailureNode,
            testFailureNode: removedFailureNode,
            testSuccessNode: removedSuccessNode,
            testCriticalSuccessNode: removedCriticalSuccessNode,
            ...rest
          } = choice
          void removedTest
          void removedCriticalFailureNode
          void removedFailureNode
          void removedSuccessNode
          void removedCriticalSuccessNode
          return rest
        }
        return choice
      }
    )

    const updatedDialogueNode = {
      ...parent.dialogueNode,
      data: { ...parent.dialogueNode.data, choices: updatedChoices },
    }
    newNodes = state.nodes
      .map((n) => (n.id === parent.dialogueNodeId ? updatedDialogueNode : n))
      .filter((n) => n.id !== nodeId)
    newEdges = state.edges.filter(
      (e) => e.source !== nodeId && e.target !== nodeId
    )
  } else {
    newNodes = state.nodes.map(node => {
      if (node.type !== 'dialogueNode' || !node.data.choices) return node
      const choices = node.data.choices as Choice[]
      let modified = false
      const updatedChoices = choices.map((c, idx) => {
        const possibleId = `test-node-${node.id}-choice-${idx}`
        
        if (possibleId === nodeId || c.testSuccessNode === nodeId || c.testFailureNode === nodeId) {
          modified = true
          const {
            test: removedTest,
            testCriticalFailureNode: removedCriticalFailureNode,
            testFailureNode: removedFailureNode,
            testSuccessNode: removedSuccessNode,
            testCriticalSuccessNode: removedCriticalSuccessNode,
            ...rest
          } = c
          void removedTest
          void removedCriticalFailureNode
          void removedFailureNode
          void removedSuccessNode
          void removedCriticalSuccessNode
          return rest
        }
        return c
      })
      return modified ? { ...node, data: { ...node.data, choices: updatedChoices } } : node
    }).filter(n => n.id !== nodeId)
    
    newEdges = state.edges.filter(
      (e) => e.source !== nodeId && e.target !== nodeId
    )
  }

  const newSelectedNodeId =
    state.selectedNodeId === nodeId ? (parent?.dialogueNodeId ?? null) : state.selectedNodeId

  const surviving = new Set(newNodes.map((n) => n.id))
  const pruned = pruneGraphValidationDiagnostics(state, surviving)

  return {
    nodes: newNodes,
    edges: newEdges,
    selectedNodeId: newSelectedNodeId,
    selectedNodeIds: state.selectedNodeIds.filter((id) => id !== nodeId),
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: newNodes.length,
      edge_count: newEdges.length,
    },
    ...pruned,
  }
}

/** Retirer une réplique emporte ses barres de test et toute cible qui la visait. */
export function withoutDialogueNode(nodeId: string, state: GraphState): Partial<GraphState> {
  const testNodePrefix = `test-node-${nodeId}-`
  const associatedTestNodeIds = state.nodes
    .filter((n) => n.id.startsWith(testNodePrefix))
    .map((n) => n.id)
  const nodesToDelete = [nodeId, ...associatedTestNodeIds]

  let newNodes = state.nodes.filter((n) => !nodesToDelete.includes(n.id))

  newNodes = newNodes.map((node) => {
    if (node.type === 'dialogueNode') {
      const data = node.data as { choices?: Choice[]; nextNode?: string }
      const updatedData = { ...data }
      if (updatedData.nextNode && nodesToDelete.includes(updatedData.nextNode)) {
        delete updatedData.nextNode
      }
      if (data.choices) {
        updatedData.choices = data.choices.map((choice) => {
          const updatedChoice = { ...choice }
          if (updatedChoice.targetNode && nodesToDelete.includes(updatedChoice.targetNode)) {
            delete updatedChoice.targetNode
          }
          if (
            updatedChoice.testCriticalFailureNode &&
            nodesToDelete.includes(updatedChoice.testCriticalFailureNode)
          ) {
            delete updatedChoice.testCriticalFailureNode
          }
          if (
            updatedChoice.testFailureNode &&
            nodesToDelete.includes(updatedChoice.testFailureNode)
          ) {
            delete updatedChoice.testFailureNode
          }
          if (
            updatedChoice.testSuccessNode &&
            nodesToDelete.includes(updatedChoice.testSuccessNode)
          ) {
            delete updatedChoice.testSuccessNode
          }
          if (
            updatedChoice.testCriticalSuccessNode &&
            nodesToDelete.includes(updatedChoice.testCriticalSuccessNode)
          ) {
            delete updatedChoice.testCriticalSuccessNode
          }
          return updatedChoice
        })
      }
      return { ...node, data: updatedData }
    }

    if (node.type === 'testNode') {
      const data = node.data as {
        criticalFailureNode?: string
        failureNode?: string
        successNode?: string
        criticalSuccessNode?: string
      }
      const updatedData = { ...data }
      if (updatedData.criticalFailureNode && nodesToDelete.includes(updatedData.criticalFailureNode)) {
        delete updatedData.criticalFailureNode
      }
      if (updatedData.failureNode && nodesToDelete.includes(updatedData.failureNode)) {
        delete updatedData.failureNode
      }
      if (updatedData.successNode && nodesToDelete.includes(updatedData.successNode)) {
        delete updatedData.successNode
      }
      if (updatedData.criticalSuccessNode && nodesToDelete.includes(updatedData.criticalSuccessNode)) {
        delete updatedData.criticalSuccessNode
      }
      return { ...node, data: updatedData }
    }

    return node
  })

  const newEdges = state.edges.filter(
    (e) => !nodesToDelete.includes(e.source) && !nodesToDelete.includes(e.target)
  )
  const selectedNodeToRemove = nodesToDelete.includes(state.selectedNodeId || '')
  const survivingIds = new Set(newNodes.map((n) => n.id))
  const pruned = pruneGraphValidationDiagnostics(state, survivingIds)

  return {
    nodes: newNodes,
    edges: newEdges,
    selectedNodeId: selectedNodeToRemove ? null : state.selectedNodeId,
    selectedNodeIds: state.selectedNodeIds.filter((id) => !nodesToDelete.includes(id)),
    dialogueMetadata: {
      ...state.dialogueMetadata,
      node_count: newNodes.length,
      edge_count: newEdges.length,
    },
    ...pruned,
  }
}

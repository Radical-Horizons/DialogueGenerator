import type { Edge } from 'reactflow'
import type { Choice } from '../types/dialogueNode'

/**
 * Deep-clone les données d'un nœud en supprimant les références de connexion uniquement (AC#2 isolée, AC#3 metadata conservée).
 */
export function cloneNodeData(
  originalData: Record<string, unknown>,
  newId: string
): Record<string, unknown> {
  const data = JSON.parse(JSON.stringify(originalData)) as Record<string, unknown>
  data.id = newId
  const origTitle = originalData.title as string | undefined
  data.title = typeof origTitle === 'string' && origTitle.length > 0 ? `${origTitle} (copie)` : ''
  delete data.nextNode
  if (data.choices && Array.isArray(data.choices)) {
    data.choices = (data.choices as Array<Choice & { targetNode?: string; testSuccessNode?: string; testFailureNode?: string; testCriticalSuccessNode?: string; testCriticalFailureNode?: string }>).map((choice) => {
      const {
        targetNode,
        testSuccessNode,
        testFailureNode,
        testCriticalSuccessNode,
        testCriticalFailureNode,
        ...rest
      } = choice
      void targetNode
      void testSuccessNode
      void testFailureNode
      void testCriticalSuccessNode
      void testCriticalFailureNode
      return rest
    })
  }
  delete data.testCriticalFailureNode
  delete data.testFailureNode
  delete data.testSuccessNode
  delete data.testCriticalSuccessNode
  return data
}

/**
 * Ajoute au graphe les arêtes créées pour un nouveau dialogue (lien vers ses barres de test),
 * sans reprendre le reste de la normalisation : les arêtes existantes restent intactes.
 */
export function appendEdgesOfNewDialogueNode(
  nodeId: string,
  currentEdges: Edge[],
  normalizedEdges: Edge[]
): Edge[] {
  const testBarPrefix = `test-node-${nodeId}-`
  const knownEdgeIds = new Set(currentEdges.map((e) => e.id))
  const newEdges = normalizedEdges.filter(
    (e) =>
      !knownEdgeIds.has(e.id) && (e.source === nodeId || e.source.startsWith(testBarPrefix))
  )
  return newEdges.length > 0 ? [...currentEdges, ...newEdges] : currentEdges
}

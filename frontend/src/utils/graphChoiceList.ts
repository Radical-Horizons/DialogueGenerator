import type { Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import { reprojectDocument } from './reprojectDocument'

type ChoiceListHolder = { choices?: unknown; nextNode?: unknown; [key: string]: unknown }

/**
 * Ajout ou retrait d'une réponse (story 18.6, lot B) : `edit` modifie la liste des réponses (et
 * `nextNode`) du nœud du document, puis tout est reprojeté — arêtes, barres de test et issues
 * suivent l'index des réponses.
 */
export function editChoiceList(
  node: Node,
  state: GraphState,
  edit: (holder: ChoiceListHolder) => void
): Partial<GraphState> | null {
  const doc = JSON.parse(JSON.stringify(state.document)) as Record<string, unknown>
  const docNode = ((doc.nodes as ChoiceListHolder[] | undefined) ?? []).find((n) => n.id === node.id)
  if (!docNode) return null
  edit(docNode)
  return reprojectDocument(doc, state)
}

/** Une sélection qui visait un nœud disparu (barre de test d'une réponse retirée) revient à la réplique. */
export function keepSelectionOnSurvivors(nodeId: string, patch: Partial<GraphState>, state: GraphState): Partial<GraphState> {
  const survivors = new Set((patch.nodes ?? state.nodes).map((n) => n.id))
  if (state.selectedNodeIds.every((id) => survivors.has(id)) && (!state.selectedNodeId || survivors.has(state.selectedNodeId))) {
    return patch
  }
  const fellBack = state.selectedNodeId !== null && !survivors.has(state.selectedNodeId)
  const kept = state.selectedNodeIds.filter((id) => survivors.has(id))
  return {
    ...patch,
    selectedNodeId: fellBack ? nodeId : state.selectedNodeId,
    // Les deux champs de la sélection restent d'accord : la réplique reprise y figure.
    selectedNodeIds: fellBack && !kept.includes(nodeId) ? [...kept, nodeId] : kept,
  }
}

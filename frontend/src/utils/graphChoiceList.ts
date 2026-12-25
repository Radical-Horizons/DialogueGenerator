import type { Node } from 'reactflow'
import type { GraphState } from '../store/types/graphState'
import { updateDialogueNodeDirectly } from './graphNodeUpdate'
import { reprojectDocument } from './reprojectDocument'

type ChoiceListHolder = { choices?: unknown; nextNode?: unknown; [key: string]: unknown }

/**
 * Ajout ou retrait d'une réponse (story 18.6, lot B) : `edit` modifie la liste des réponses (et
 * `nextNode`) du nœud du document, puis tout est reprojeté — arêtes, barres de test et issues
 * suivent l'index des réponses. Sans document, même édition sur les données du nœud.
 */
export function editChoiceList(
  node: Node,
  state: GraphState,
  edit: (holder: ChoiceListHolder) => void
): Partial<GraphState> | null {
  if (state.document != null && state.layout != null) {
    const doc = JSON.parse(JSON.stringify(state.document)) as Record<string, unknown>
    const docNode = ((doc.nodes as ChoiceListHolder[] | undefined) ?? []).find((n) => n.id === node.id)
    if (!docNode) return null
    edit(docNode)
    return reprojectDocument(doc, state)
  }
  const data = JSON.parse(JSON.stringify(node.data ?? {})) as ChoiceListHolder
  edit(data)
  const patch = updateDialogueNodeDirectly(node.id, { data }, state)
  if (data.nextNode !== undefined || !patch.edges) return patch
  const edges = patch.edges.filter(
    (e) => !(e.source === node.id && (e.data as { edgeType?: string } | undefined)?.edgeType === 'nextNode')
  )
  return { ...patch, edges, dialogueMetadata: { ...state.dialogueMetadata, node_count: (patch.nodes ?? state.nodes).length, edge_count: edges.length } }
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

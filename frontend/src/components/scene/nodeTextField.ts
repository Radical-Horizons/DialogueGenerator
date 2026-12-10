import { useGraphStore } from '../../store/graphStore'

/** Textes d'une réplique qui s'écrivent sur place dans la scène (stories 18.5b, 18.7). */
export type NodeTextField = 'line' | 'speaker' | 'title'

export const readNodeText =
  (nodeId: string, field: NodeTextField) =>
  (state: ReturnType<typeof useGraphStore.getState>): string => {
    const value = state.nodes.find((n) => n.id === nodeId)?.data?.[field]
    return typeof value === 'string' ? value : ''
  }

/** Écrit un texte sur les données courantes du nœud : jamais une copie périmée (garde-fou 3). */
export function commitNodeText(nodeId: string, field: NodeTextField, text: string): void {
  const { nodes, updateNode, clearDocumentFieldError } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || node.data?.[field] === text) return
  updateNode(nodeId, { data: { ...node.data, [field]: text } })
  clearDocumentFieldError(nodeId, field)
}

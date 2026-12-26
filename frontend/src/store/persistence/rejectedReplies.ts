/** Le serveur a la scène sans une réplique rejetée : son coût se marque, au mieux, sans rien retenir. */
import { markNodeDeleted } from '../../api/llmUsage'
import type { GraphStore } from '../types/graphState'
import type { OngoingSave } from './ongoingSave'

export function settleRejectedReplies(
  { getState, setState }: GraphStore,
  { documentId, payload }: OngoingSave,
): void {
  const rejected = getState().rejectedNodeIds[documentId]
  if (!rejected) return
  // Encore dans la scène envoyée : rejet annulé depuis, ou envoi parti avant lui.
  const sentIds = new Set((payload.document.nodes as Array<{ id: string }>).map(({ id }) => id))
  const removed = rejected.filter((id) => !sentIds.has(id))
  if (removed.length === 0) return
  setState((state) => ({
    rejectedNodeIds: { ...state.rejectedNodeIds, [documentId]: rejected.filter((id) => sentIds.has(id)) },
  }))
  for (const id of removed) {
    markNodeDeleted(id, documentId).catch((err) => {
      console.warn('Coût de la réplique rejetée non marqué :', err)
    })
  }
}

/**
 * Coût des répliques rejetées, au mieux, sans rien retenir : marqué supprimé quand le serveur a la
 * scène sans elles, rendu actif quand il la reçoit de nouveau avec elles (« Annuler », CTRL+Z).
 */
import { markNodeDeleted, restoreNodeCalls } from '../../api/llmUsage'
import type { GraphStore, RejectedReply } from '../types/graphState'
import type { OngoingSave } from './ongoingSave'

/** Répliques au coût marqué, par dialogue : comme la pile d'annulation, elles ne passent pas un rechargement. */
const marked = new Map<string, Array<RejectedReply & { callIds: Promise<string[]> }>>()

async function restoreCost({ id }: RejectedReply, documentId: string, callIds: Promise<string[]>): Promise<void> {
  try {
    const calls = await callIds
    if (calls.length > 0) await restoreNodeCalls(id, documentId, calls)
  } catch (err) {
    console.warn('Coût de la réplique rendue encore marqué comme rejeté :', err)
  }
}

export function settleRejectedReplies(
  { getState, setState }: GraphStore,
  { documentId, payload }: OngoingSave,
): void {
  const sent = new Map(
    (payload.document.nodes as Array<{ id: string; line?: unknown }>).map(({ id, line }) => [id, line]),
  )
  // Même identifiant et même texte : c'est elle, et non une autre générée à sa place (START).
  const known = marked.get(documentId) ?? []
  const back = known.filter(({ id, line }) => sent.has(id) && sent.get(id) === line)
  const waiting = getState().rejectedReplies[documentId] ?? []
  // Encore dans la scène envoyée : rejet annulé depuis, ou envoi parti avant lui.
  const removed = waiting.filter(({ id }) => !sent.has(id))
  if (back.length === 0 && removed.length === 0) return

  // Rendue, elle attend de nouveau : CTRL+Y la rejette encore.
  setState((state) => ({
    rejectedReplies: {
      ...state.rejectedReplies,
      [documentId]: [...waiting.filter(({ id }) => sent.has(id)), ...back.map(({ id, line }) => ({ id, line }))],
    },
  }))
  for (const reply of back) void restoreCost(reply, documentId, reply.callIds)
  marked.set(documentId, [
    ...known.filter((reply) => !back.includes(reply)),
    ...removed.map((reply) => ({
      ...reply,
      callIds: markNodeDeleted(reply.id, documentId).catch((err) => {
        console.warn('Coût de la réplique rejetée non marqué :', err)
        return []
      }),
    })),
  ])
}

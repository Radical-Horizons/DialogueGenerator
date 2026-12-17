/**
 * « Pourquoi ? » actif ou grisé (story 20.21) : une réplique a une génération rattachée si
 * l'historique d'usage du dialogue la cite (`breakdown[].node_id`, appel réussi, non supprimé).
 * Un `getDialogueCosts` par scène, relu à chaque arrivée d'une génération (`writeSlotStore.arrivals`) :
 * la réplique qui vient d'arriver devient discutable sans recharger. Une trace introuvable (404)
 * vue pendant la session grise la réplique jusqu'au changement de dialogue.
 */
import { useEffect } from 'react'
import { getDialogueCosts } from '../api/llmUsage'
import { useDiscussionStore } from '../store/discussionStore'
import { useGraphStore } from '../store/graphStore'
import { openDialogueId } from '../store/utils/dialogueOrigin'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { usageDialogueId } from '../utils/usageDialogueId'

export type DiscussionAvailability = 'available' | 'none' | 'lost'

/** Répliques citées par un appel réussi et non supprimé de l'historique d'usage. */
export function generatedNodeIds(breakdown: readonly { node_id?: string | null; success: boolean; deleted: boolean }[]): Set<string> {
  const ids = new Set<string>()
  for (const entry of breakdown) {
    if (entry.node_id && entry.success && !entry.deleted) ids.add(entry.node_id)
  }
  return ids
}

/**
 * Lit les générations rattachées et les discussions de la scène ouverte ; monté une fois, par la
 * scène, pour un écrivain seulement (un invité ou un lecteur n'appelle rien).
 */
export function useDiscussionAvailabilityLoader(enabled: boolean): void {
  const dialogueId = useGraphStore((state) => {
    const id = openDialogueId(state)
    return id ? usageDialogueId(id) : null
  })
  const arrivals = useWriteSlotStore((state) => state.arrivals)

  useEffect(() => {
    if (!enabled || !dialogueId) return
    void useDiscussionStore.getState().loadDiscussions()
  }, [enabled, dialogueId])

  useEffect(() => {
    if (!enabled || !dialogueId) return
    let cancelled = false
    getDialogueCosts(dialogueId)
      .then((costs) => {
        if (!cancelled) useDiscussionStore.getState().setGenerated(dialogueId, generatedNodeIds(costs.breakdown ?? []))
      })
      .catch(() => {
        // Sans historique lisible, chaque « Pourquoi ? » reste grisé : rien n'est promis.
      })
    return () => {
      cancelled = true
    }
  }, [enabled, dialogueId, arrivals])
}

/** État de « Pourquoi ? » pour une réplique de la scène ouverte. */
export function useDiscussionAvailability(nodeId: string): DiscussionAvailability {
  return useDiscussionStore((state) => {
    if (state.lost.has(nodeId)) return 'lost'
    return state.generated?.has(nodeId) ? 'available' : 'none'
  })
}

/** Nombre de discussions déjà ouvertes sur la réplique (« ◆ n »). */
export function useDiscussionCount(nodeId: string): number {
  return useDiscussionStore((state) => state.discussions[nodeId]?.length ?? 0)
}

/**
 * « Pourquoi ? » actif ou grisé (story 20.21) : une réplique a une génération rattachée si
 * l'historique d'usage du dialogue la cite (`breakdown[].node_id`, appel réussi, non supprimé, qui a
 * écrit le nœud : `node_generation`, faux pour une réécriture de sélection). Un `getDialogueCosts`
 * par scène, relu à chaque arrivée par l'emplacement ou un lot de scène (`writeSlotStore.arrivals`)
 * et, 500 ms après, quand le graphe gagne une réplique sans génération connue (lot de la sélection
 * multiple, anciennes voies de génération) ou qu'une réplique écrite à la main garde une option
 * générée : la réplique devient discutable sans recharger.
 * Une trace introuvable (404) vue pendant la session grise la réplique jusqu'au changement de dialogue.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { getDialogueCosts } from '../api/llmUsage'
import { useDiscussionStore } from '../store/discussionStore'
import { useGraphStore } from '../store/graphStore'
import { openDialogueId } from '../store/utils/dialogueOrigin'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { usageDialogueId } from '../utils/usageDialogueId'

/**
 * Délai avant de relire l'historique : un lot pose plusieurs répliques d'affilée, et « Garder »
 * referme les options au moment où il inscrit la sienne au suivi d'usage.
 */
export const UNKNOWN_NODE_REFRESH_MS = 500

export type DiscussionAvailability = 'available' | 'none' | 'lost'

/** Répliques citées par un appel réussi et non supprimé de l'historique d'usage. */
export function generatedNodeIds(
  breakdown: readonly { node_id?: string | null; success: boolean; deleted: boolean; node_generation?: boolean }[],
): Set<string> {
  const ids = new Set<string>()
  for (const entry of breakdown) {
    if (entry.node_id && entry.success && !entry.deleted && entry.node_generation !== false) ids.add(entry.node_id)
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
  // Nombre de répliques sans génération connue : il monte quand une autre voie pose une réplique.
  const generated = useDiscussionStore((state) => state.generated)
  const unknownCount = useGraphStore(
    useCallback(
      (state: { nodes: readonly { id: string }[] }) => {
        let count = 0
        for (const node of state.nodes) if (!generated?.has(node.id)) count++
        return count
      },
      [generated],
    ),
  )
  const lastUnknown = useRef(unknownCount)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const grew = unknownCount > lastUnknown.current
    lastUnknown.current = unknownCount
    if (!enabled || !dialogueId || !grew) return
    const timer = setTimeout(() => setRefresh((n) => n + 1), UNKNOWN_NODE_REFRESH_MS)
    return () => clearTimeout(timer)
  }, [enabled, dialogueId, unknownCount])

  // Une option générée n'écrit la réplique qu'une fois gardée, ce qu'aucune arrivée ne signale.
  useEffect(() => {
    if (!enabled || !dialogueId) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const unsubscribe = useWriteSlotStore.subscribe(({ replies }, { replies: before }) => {
      if (replies === before) return
      const known = useDiscussionStore.getState().generated
      const kept = Object.entries(before).some(
        ([key, { nodeId, options, shown }]) => !replies[key] && options[shown]?.callId && !known?.has(nodeId),
      )
      if (!kept) return
      clearTimeout(timer)
      timer = setTimeout(() => setRefresh((n) => n + 1), UNKNOWN_NODE_REFRESH_MS)
    })
    return () => {
      unsubscribe()
      clearTimeout(timer)
    }
  }, [enabled, dialogueId])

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
  }, [enabled, dialogueId, arrivals, refresh])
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

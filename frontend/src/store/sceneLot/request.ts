/** Ce que l'aperçu et le lancement d'un lot envoient de la scène ouverte, et ce que dit un refus du serveur. */
import type { SceneLotGeneration } from '../../api/sceneLots'
import {
  buildParentSpec,
  buildSceneBatchCommonBody,
  serializeSceneLotNodes,
} from '../../utils/sceneLotRequest'
import { useGraphStore } from '../graphStore'
import { openDialogueId } from '../utils/dialogueOrigin'
import { busySlotRefs } from '../writeSlotStore'

/** Corps commun du lot : nœuds de la scène, réglages et une requête par parent demandé. */
export async function generationBody(parentIds: string[]): Promise<SceneLotGeneration> {
  // Tout se lit avant l'attente : l'auteur peut ouvrir une autre scène pendant ce temps.
  const state = useGraphStore.getState()
  const dialogueId = openDialogueId(state)
  const dialogue_nodes = serializeSceneLotNodes(state.nodes)
  const busy_slots = dialogueId ? busySlotRefs(dialogueId) : []
  const parents = parentIds.flatMap((id) => {
    const spec = buildParentSpec(id)
    return spec ? [spec] : []
  })
  const common = await buildSceneBatchCommonBody(parentIds[0] ?? null)
  return { ...common, dialogue_nodes, parents, busy_slots }
}

/** `message` : la raison du serveur telle quelle, sans les détails techniques qu'ajoute `getErrorMessage`. */
export function serverRefusal(error: unknown): { status?: number; code?: string; jobId?: string; message?: string } {
  const response = (error as {
    response?: { status?: number; data?: { error?: { code?: string; message?: string; details?: { job_id?: string } } } }
  })?.response
  const refusal = response?.data?.error
  return { status: response?.status, code: refusal?.code, jobId: refusal?.details?.job_id, message: refusal?.message }
}

/** Ce que l'aperçu et le lancement d'un lot envoient de la scène ouverte. */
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

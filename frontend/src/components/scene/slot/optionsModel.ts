/**
 * Options d'une réplique générée (story 20.11 lot C) : libellés, raison d'une Variante éteinte,
 * job de variante du dialogue ouvert, forme « option de la page Générer » pour la comparaison.
 */
import type { GenerationOptionSlot } from '../../../store/generationOptionsStore'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  ACTIVE_STATUSES,
  MAX_REPLY_OPTIONS,
  useWriteSlotGeneration,
  variantKey,
  type ReplyContent,
  type ReplyOptions,
  type WriteSlotGeneration,
} from '../../../store/writeSlotStore'
import type { GenerateUnityDialogueResponse } from '../../../types/api'

export const OPTIONS_LEGEND = 'TEXTE GÉNÉRÉ — S’ÉCLAIRCIT DÈS LA PREMIÈRE RETOUCHE'
export const MAX_OPTIONS_REASON = `${MAX_REPLY_OPTIONS} OPTIONS AU PLUS — RÉESSAYER REMPLACE L’OPTION AFFICHÉE`
export const VARIANT_BUSY_REASON = 'UNE VARIANTE S’ÉCRIT DÉJÀ'
export const BUDGET_REACHED_REASON = 'PLAFOND ATTEINT'

/** Job de variante de cette réplique dans le dialogue ouvert. */
export function useVariantGeneration(nodeId: string): WriteSlotGeneration | null {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  return useWriteSlotGeneration(dialogueId ? variantKey(dialogueId, nodeId) : null)
}

/** Pourquoi Variante est éteinte, `null` si elle peut partir. */
export function variantBlockedReason(
  reply: ReplyOptions,
  variantJob: WriteSlotGeneration | null,
  budgetReached: boolean,
): string | null {
  if (variantJob && ACTIVE_STATUSES.has(variantJob.status)) return VARIANT_BUSY_REASON
  if (budgetReached) return BUDGET_REACHED_REASON
  if (reply.options.length >= MAX_REPLY_OPTIONS) return MAX_OPTIONS_REASON
  return null
}

/** Une option, sous la forme d'une option de la page Générer (JSON Unity d'un seul nœud). */
export function optionSlotOf(index: number, content: ReplyContent, speaker: string): GenerationOptionSlot {
  const node = { speaker, line: content.line, choices: content.choices }
  return {
    index,
    jobId: null,
    status: 'completed',
    error: null,
    result: { json_content: JSON.stringify([node]), title: content.title } as GenerateUnityDialogueResponse,
  }
}


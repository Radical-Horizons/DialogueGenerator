/**
 * Options d'une réplique générée (story 20.11 lot C) : libellés, raison d'une Variante éteinte,
 * job de variante du dialogue ouvert, diagnostic pour la comparaison côte à côte.
 */
import type { KeyboardEvent } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { useWriteSlotGeneration, useWriteSlotStore } from '../../../store/writeSlotStore'
import {
  ACTIVE_STATUSES,
  variantKey,
  type ReplyContent,
  type ReplyOptions,
  type WriteSlotGeneration,
} from '../../../store/writeSlot/model'
import { MAX_REPLY_OPTIONS } from '../../../utils/editJournalModel'
import { computeOptionDiagnostics, type OptionDiagnostics } from '../../../utils/generationOptionDiagnostics'
import { isTextEntryElement } from '../../../utils/keyboardTargets'
import { speakerKey } from '../../../utils/sceneDramatis'
import { sceneFicheNames, type SceneSheet } from '../../../utils/sceneSheet'

export const OPTIONS_LEGEND = 'TEXTE GÉNÉRÉ — S’ÉCLAIRCIT DÈS LA PREMIÈRE RETOUCHE'
export const MAX_OPTIONS_REASON = `${MAX_REPLY_OPTIONS} OPTIONS AU PLUS — RÉESSAYER REMPLACE L’OPTION AFFICHÉE`
export const VARIANT_BUSY_REASON = 'UNE VARIANTE S’ÉCRIT DÉJÀ'
export const BUDGET_REACHED_REASON = 'PLAFOND ATTEINT'

/** Les mêmes raisons, en phrases, pour la note d'une action inactive (`InactiveAction`). */
export const VARIANT_BUSY_NOTE = "Une variante s'écrit déjà."
export const BUDGET_REACHED_NOTE = 'Budget mensuel atteint.'
export const MAX_OPTIONS_NOTE = `${MAX_REPLY_OPTIONS} options au plus : Réessayer remplace l'option affichée.`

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

const REASON_NOTES: Record<string, string> = {
  [VARIANT_BUSY_REASON]: VARIANT_BUSY_NOTE,
  [BUDGET_REACHED_REASON]: BUDGET_REACHED_NOTE,
  [MAX_OPTIONS_REASON]: MAX_OPTIONS_NOTE,
}

/** `variantBlockedReason` en phrase, là où la raison ne se lit pas déjà à côté du bouton. */
export function variantBlockedNote(...args: Parameters<typeof variantBlockedReason>): string | null {
  const reason = variantBlockedReason(...args)
  return reason && REASON_NOTES[reason]
}

/** ← → hors d'un champ : l'option voisine s'affiche ; vrai si la touche a servi. */
export function stepOptionByKey(event: KeyboardEvent<HTMLElement>, { nodeId, options, shown }: ReplyOptions): boolean {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return false
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || isTextEntryElement(event.target)) return false
  const next = shown + (event.key === 'ArrowLeft' ? -1 : 1)
  if (options.length < 2) return false
  event.preventDefault()
  event.stopPropagation()
  if (next >= 0 && next < options.length) useWriteSlotStore.getState().showOption(nodeId, next)
  return true
}

/** Diagnostic d'une option ; le locuteur n'est pas une fiche à citer : c'est lui qui parle. */
export function optionDiagnosticsOf(
  content: Pick<ReplyContent, 'line' | 'choices'>,
  speaker: string,
  sheet: SceneSheet,
): OptionDiagnostics {
  return computeOptionDiagnostics(
    JSON.stringify([{ speaker, line: content.line, choices: content.choices }]),
    sceneFicheNames(sheet).filter((name) => speakerKey(name) !== speakerKey(speaker)),
  )
}


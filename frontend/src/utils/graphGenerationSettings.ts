/**
 * Réglages envoyés par toutes les générations du graphe (story 20.25) : budget de contexte de
 * la fiche de scène et raisonnement de session. generate-node, régénération, lot et estimation
 * passent par ici : ce que montre le tiroir Contexte est ce que la génération envoie.
 */
import {
  REASONING_EFFORT_MODELS,
  normalizeModelId,
  reasoningEffortOptionsFor,
} from '../constants'
import type { GraphGenerationSettings } from '../types/graph'
import { DEFAULT_REASONING_EFFORT, useLLMStore } from '../store/llmStore'

/** Le modèle a-t-il un réglage de raisonnement (sélecteur du tiroir) ? */
export function modelHasReasoning(model: string): boolean {
  return (REASONING_EFFORT_MODELS as readonly string[]).includes(normalizeModelId(model))
}

/** Niveau envoyé pour ce modèle ; `undefined` = défaut du modèle (rien n'est envoyé). */
export function reasoningEffortFor(model: string, effort: string | undefined): string | undefined {
  if (!effort || effort === DEFAULT_REASONING_EFFORT || !modelHasReasoning(model)) return undefined
  return reasoningEffortOptionsFor(model).some((option) => option.value === effort)
    ? effort
    : undefined
}

/** Champs `max_context_tokens` / `reasoning_effort` d'une requête du graphe. */
export function graphGenerationSettings(options: {
  maxContextTokens: number | undefined
  model: string
  reasoningEffort: string | undefined
}): GraphGenerationSettings {
  const effort = reasoningEffortFor(options.model, options.reasoningEffort)
  return {
    ...(options.maxContextTokens ? { max_context_tokens: options.maxContextTokens } : {}),
    ...(effort ? { reasoning_effort: effort } : {}),
  }
}

/** Mêmes champs, lus dans le store de session (modèle et raisonnement courants). */
export function currentGraphGenerationSettings(
  maxContextTokens: number | undefined,
  model?: string,
): GraphGenerationSettings {
  const state = useLLMStore.getState?.()
  return graphGenerationSettings({
    maxContextTokens,
    model: model ?? state?.model ?? '',
    reasoningEffort: state?.reasoningEffort,
  })
}

/**
 * Plafond serveur du budget AUTO d'une génération du graphe.
 *
 * Doit correspondre à `Defaults.CONTEXT_TOKENS` de constants.py (aucun endpoint ne l'expose).
 */
export const GRAPH_AUTO_CONTEXT_TOKENS = 40000

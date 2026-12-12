/**
 * Réglages envoyés par toutes les générations du graphe : budget de contexte de la fiche de
 * scène et raisonnement de session (story 20.25), puis règles du jeu, prompt système, nombre de
 * réponses et longueur maximale de Réglages › Modèles et budget (story 20.27 lot C).
 * generate-node, régénération, lot et estimation passent par ici : ce que montrent le tiroir
 * Contexte et les Réglages est ce que la génération envoie.
 */
import {
  REASONING_EFFORT_MODELS,
  normalizeModelId,
  reasoningEffortOptionsFor,
} from '../constants'
import type { GraphGenerationSettings } from '../types/graph'
import { DEFAULT_REASONING_EFFORT, useLLMStore } from '../store/llmStore'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import {
  sceneGenerationRequestFields,
  type SceneGenerationSettings,
} from './sceneGenerationSettings'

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

/**
 * Champs de réglage d'une requête du graphe. Sans `scene`, les réglages de génération des
 * scènes sont lus dans leur store.
 */
export function graphGenerationSettings(options: {
  maxContextTokens: number | undefined
  model: string
  reasoningEffort: string | undefined
  scene?: SceneGenerationSettings
}): GraphGenerationSettings {
  const effort = reasoningEffortFor(options.model, options.reasoningEffort)
  const scene = options.scene ?? useSceneGenerationSettingsStore.getState().settings
  return {
    ...sceneGenerationRequestFields(scene),
    ...(options.maxContextTokens ? { max_context_tokens: options.maxContextTokens } : {}),
    ...(effort ? { reasoning_effort: effort } : {}),
  }
}

/**
 * Nombre de réponses choisi pour cet appel (« Nombre maximum de choix » du panneau IA) : il
 * l'emporte sur les Réglages. `null` = libre ; absent = rien de choisi, les Réglages valent.
 */
export function withCallMaxChoices(
  settings: GraphGenerationSettings,
  maxChoices: number | null | undefined,
): GraphGenerationSettings {
  if (maxChoices === undefined) return settings
  const rest = { ...settings }
  delete rest.max_choices
  delete rest.choices_mode
  return maxChoices === null
    ? { ...rest, choices_mode: 'free' }
    : { ...rest, max_choices: maxChoices, choices_mode: 'capped' }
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

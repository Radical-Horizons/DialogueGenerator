/** Corps de `POST /context/optimize` pour la scène : le contexte et les réglages d'une génération. */
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { useNarrativeGuidesStore } from '../../../store/narrativeGuidesStore'
import { useSceneGenerationSettingsStore } from '../../../store/sceneGenerationSettingsStore'
import { useVocabularyStore } from '../../../store/vocabularyStore'
import type { OptimizeContextRequest } from '../../../types/api'
import { GRAPH_AUTO_CONTEXT_TOKENS } from '../../../utils/graphGenerationSettings'
import {
  composeSceneInstructions,
  GRAPH_DEFAULT_REPLY_INSTRUCTION,
  type SceneGeneration,
} from '../../../utils/sceneSheet'

export type SceneGenerationWithVoice = SceneGeneration & { authorProfile: string | undefined }

/** Plafond du bloc contexte envoyé : celui de la fiche, sinon celui d'AUTO. */
export function sceneContextCap(generation: SceneGeneration): number {
  return generation.maxContextTokens ?? GRAPH_AUTO_CONTEXT_TOKENS
}

function fieldConfigsWithEssential(): Record<string, string[]> | undefined {
  const { fieldConfigs, essentialFields } = useContextConfigStore.getState()
  const entries = Object.entries(fieldConfigs).map(([elementType, fields]) => [
    elementType,
    [...new Set([...(essentialFields[elementType] ?? []), ...fields])],
  ])
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

export function buildSceneOptimizeRequest(generation: SceneGenerationWithVoice): OptimizeContextRequest {
  const config = useContextConfigStore.getState()
  const { vocabularyConfig } = useVocabularyStore.getState()
  const { systemPrompt } = useSceneGenerationSettingsStore.getState().settings

  return {
    user_instructions: composeSceneInstructions(generation.brief, GRAPH_DEFAULT_REPLY_INSTRUCTION),
    context_selections: generation.contextSelections,
    npc_speaker_id: generation.npcSpeakerId,
    max_context_tokens: sceneContextCap(generation),
    system_prompt_override: systemPrompt?.trim() ? systemPrompt : undefined,
    author_profile: generation.authorProfile,
    max_choices: null,
    choices_mode: 'free',
    narrative_tags: generation.narrativeTags,
    vocabulary_config: vocabularyConfig
      ? (vocabularyConfig as unknown as Record<string, string>)
      : undefined,
    include_narrative_guides: useNarrativeGuidesStore.getState().includeNarrativeGuides,
    field_configs: fieldConfigsWithEssential(),
    organization_mode: config.organization,
    optimization_rules: {
      pinned_entity_keys: config.contextOptimizationPinnedKeys,
      strategy: config.contextOptimizationStrategy,
      pre_generation_proxy_warning_threshold_percent: config.contextOptimizationProxyThreshold,
    },
  }
}

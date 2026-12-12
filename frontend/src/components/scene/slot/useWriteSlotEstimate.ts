/**
 * Estimation d'un emplacement à écrire au repos (story 20.11 lot B) : même requête que la
 * génération (fiche de scène, Réglages, modèle de session, réponse et issue visées), consigne
 * comprise, relancée 400 ms après la dernière frappe (`useEstimation`).
 */
import { useMemo } from 'react'
import { useEstimation } from '../../../hooks/useEstimation'
import { useSceneGeneration } from '../../../hooks/useSceneSheet'
import { useGraphStore } from '../../../store/graphStore'
import { generateNodeParentContent } from '../../../store/slices/generationSlice'
import { useLLMStore } from '../../../store/llmStore'
import { useSceneGenerationSettingsStore } from '../../../store/sceneGenerationSettingsStore'
import type { WriteSlotTarget } from '../../../store/writeSlotStore'
import type { EstimateCostRequest } from '../../../types/graph'
import { serializeDialogueNodesForApi } from '../../../utils/dialoguePathContext'
import { currentGraphGenerationSettings } from '../../../utils/graphGenerationSettings'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../../utils/sceneSheet'

export function useWriteSlotEstimate(target: WriteSlotTarget, instructions: string, enabled: boolean) {
  const nodes = useGraphStore((state) => state.nodes)
  const layout = useGraphStore((state) => state.layout)
  const sceneGeneration = useSceneGeneration(target.parentNodeId)
  const sceneSettings = useSceneGenerationSettingsStore((state) => state.settings)
  const model = useLLMStore((state) => state.model)
  const reasoningEffort = useLLMStore((state) => state.reasoningEffort)
  const { parentNodeId, choiceIndex, outcome } = target

  const request = useMemo<EstimateCostRequest | null>(() => {
    if (!enabled) return null
    const parent = nodes.find((node) => node.id === parentNodeId)
    if (!parent) return null
    return {
      parent_node_id: parentNodeId,
      parent_node_content: generateNodeParentContent({ nodes, layout }, parent),
      user_instructions: composeSceneInstructions(
        sceneGeneration.brief,
        instructions.trim() || GRAPH_DEFAULT_REPLY_INSTRUCTION,
      ),
      context_selections: sceneGeneration.contextSelections as unknown as Record<string, unknown>,
      llm_model_identifier: model,
      target_choice_index: choiceIndex ?? undefined,
      ...(outcome ? { target_outcome: outcome } : {}),
      generate_all_choices: false,
      dialogue_nodes: serializeDialogueNodesForApi(nodes),
      npc_speaker_id: sceneGeneration.npcSpeakerId,
      player_character_id: sceneGeneration.playerCharacterId,
      narrative_tags: sceneGeneration.narrativeTags,
      author_profile: sceneGeneration.authorProfile,
      // Mêmes réglages que la requête facturée (`buildGenerateNodeRequest`), lus dans leurs stores.
      ...currentGraphGenerationSettings(sceneGeneration.maxContextTokens, model),
    }
    // `reasoningEffort` et `sceneSettings` ne servent qu'à relire les Réglages quand ils changent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, nodes, layout, parentNodeId, choiceIndex, outcome, instructions, sceneGeneration, model, reasoningEffort, sceneSettings])

  // Une carte déplacée change `nodes` sans changer la requête : même identité, pas de nouvelle estimation.
  const json = request ? JSON.stringify(request) : null
  const stableRequest = useMemo<EstimateCostRequest | null>(() => (json ? (JSON.parse(json) as EstimateCostRequest) : null), [json])

  return useEstimation({ type: 'graph', request: stableRequest })
}

/** Libellé du modèle de session, en capitales : « GPT-6.2 SOL ». */
export function useSessionModelLabel(): string {
  const model = useLLMStore((state) => state.model)
  const label = useLLMStore((state) => state.availableModels.find((m) => m.api_identifier === model)?.display_name)
  return (label ?? model).toUpperCase()
}

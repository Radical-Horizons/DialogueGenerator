/**
 * Estimation d'un emplacement à écrire au repos (story 20.11 lot B) : même requête que la
 * génération (fiche de scène, Réglages, modèle de session, réponse et issue visées), consigne
 * comprise, relancée 400 ms après la dernière frappe (`useEstimation`).
 */
import { useMemo } from 'react'
import { useEstimation } from '../../../hooks/useEstimation'
import { useSceneGeneration } from '../../../hooks/useSceneSheet'
import { useGraphStore } from '../../../store/graphStore'
import { useLLMStore } from '../../../store/llmStore'
import { useSceneGenerationSettingsStore } from '../../../store/sceneGenerationSettingsStore'
import type { WriteSlotTarget } from '../../../store/writeSlotStore'
import type { EstimateCostRequest } from '../../../types/graph'
import { serializeDialogueNodesForApi } from '../../../utils/dialoguePathContext'
import { graphGenerationSettings } from '../../../utils/graphGenerationSettings'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../../utils/sceneSheet'

export function useWriteSlotEstimate(target: WriteSlotTarget, instructions: string, enabled: boolean) {
  const nodes = useGraphStore((state) => state.nodes)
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
      parent_node_content: (parent.data ?? {}) as Record<string, unknown>,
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
      ...graphGenerationSettings({
        maxContextTokens: sceneGeneration.maxContextTokens,
        model,
        reasoningEffort,
        scene: sceneSettings,
      }),
    }
  }, [enabled, nodes, parentNodeId, choiceIndex, outcome, instructions, sceneGeneration, model, reasoningEffort, sceneSettings])

  return useEstimation({ type: 'graph', request })
}

/** Libellé du modèle de session, en capitales : « GPT-6.2 SOL ». */
export function useSessionModelLabel(): string {
  const model = useLLMStore((state) => state.model)
  const label = useLLMStore((state) => state.availableModels.find((m) => m.api_identifier === model)?.display_name)
  return (label ?? model).toUpperCase()
}

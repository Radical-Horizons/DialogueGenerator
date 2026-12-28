/**
 * Estimation d'un emplacement à écrire au repos (story 20.11 lot B) : même requête que la
 * génération (fiche de scène, Réglages, modèle de session, réponse et issue visées), consigne
 * comprise, relancée 400 ms après la dernière frappe (`useEstimation`).
 */
import { useEffect, useMemo } from 'react'
import { useEstimation, useEstimationRunner } from '../../../hooks/useEstimation'
import { selectContentNodes, useSceneGeneration } from '../../../hooks/useSceneSheet'
import { useGraphStore } from '../../../store/graphStore'
import { generateNodeParentContent, reopenTarget } from '../../../utils/generationParentContent'
import { useLLMStore } from '../../../store/llmStore'
import { useSceneGenerationSettingsStore } from '../../../store/sceneGenerationSettingsStore'
import type { EstimateCostRequest } from '../../../types/graph'
import type { GenerateUnityDialogueRequest } from '../../../types/api'
import { serializeDialogueNodesForApi } from '../../../utils/dialoguePathContext'
import { currentGraphGenerationSettings, GRAPH_AUTO_CONTEXT_TOKENS } from '../../../utils/graphGenerationSettings'
import { usePromptSettings } from '../../../utils/promptSettings'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../../utils/sceneSheet'
import { OPENING_NODE_ID } from '../../../utils/scriptPath'
import { OPENING_DEFAULT_INSTRUCTION, type WriteSlotTarget } from '../../../store/writeSlot/model'

/**
 * `reopenNodeId` : estimation d'une variante (story 20.11 lot C), la réponse qui mène à cette
 * réplique remise ouverte, comme la requête facturée.
 *
 * Le dialogue entier part dans la requête, donc chaque frappe la change : elle se lit dans le store à
 * l'échéance, sans que la frappe redessine l'emplacement.
 */
export function useWriteSlotEstimate(
  target: WriteSlotTarget,
  instructions: string,
  enabled: boolean,
  reopenNodeId: string | null = null,
) {
  const { result, budgetExceeded, schedule, cancel } = useEstimationRunner()
  const sceneGeneration = useSceneGeneration(target.parentNodeId)
  const sceneSettings = useSceneGenerationSettingsStore((state) => state.settings)
  const promptSettings = usePromptSettings()
  const model = useLLMStore((state) => state.model)
  const reasoningEffort = useLLMStore((state) => state.reasoningEffort)
  const { parentNodeId, choiceIndex, outcome } = target

  useEffect(() => {
    if (!enabled) {
      cancel()
      return
    }
    const buildRequest = (): EstimateCostRequest | null => {
      const { nodes } = useGraphStore.getState()
      const parent = nodes.find((node) => node.id === parentNodeId)
      if (!parent) return null
      return {
        parent_node_id: parentNodeId,
        parent_node_content: reopenNodeId
          ? reopenTarget(generateNodeParentContent({ nodes }, parent), reopenNodeId)
          : generateNodeParentContent({ nodes }, parent),
        user_instructions: composeSceneInstructions(
          sceneGeneration.brief,
          instructions.trim() || GRAPH_DEFAULT_REPLY_INSTRUCTION,
        ),
        context_selections: sceneGeneration.contextSelections,
        llm_model_identifier: model,
        target_choice_index: choiceIndex ?? undefined,
        ...(outcome ? { target_outcome: outcome } : {}),
        generate_all_choices: false,
        dialogue_nodes: serializeDialogueNodesForApi(reopenNodeId ? nodes.filter((node) => node.id !== reopenNodeId) : nodes),
        npc_speaker_id: sceneGeneration.npcSpeakerId,
        player_character_id: sceneGeneration.playerCharacterId,
        narrative_tags: sceneGeneration.narrativeTags,
        author_profile: sceneGeneration.authorProfile,
        // Mêmes réglages que la requête facturée (`buildGenerateNodeRequest`), lus dans leurs stores.
        ...currentGraphGenerationSettings(sceneGeneration.maxContextTokens, model),
      }
    }
    const estimate = () => schedule(() => ({ type: 'graph', request: buildRequest() }))
    estimate()
    let content = selectContentNodes(useGraphStore.getState())
    return useGraphStore.subscribe((state) => {
      const next = selectContentNodes(state)
      if (next === content) return
      content = next
      estimate()
    })
    // `reasoningEffort`, `sceneSettings` et `promptSettings` ne servent qu'à relire les Réglages quand ils changent.
  }, [enabled, parentNodeId, choiceIndex, outcome, instructions, sceneGeneration, model, reasoningEffort, sceneSettings, promptSettings, reopenNodeId, schedule, cancel])

  return { result, budgetExceeded }
}

/**
 * Estimation de la première réplique d'une scène vide (story 20.11 lot C) : même fiche, mêmes
 * Réglages et même modèle que la requête du job d'ouverture (`buildOpeningRequest`).
 */
export function useOpeningEstimate(instructions: string, enabled: boolean) {
  const sceneGeneration = useSceneGeneration(OPENING_NODE_ID)
  const sceneSettings = useSceneGenerationSettingsStore((state) => state.settings)
  const promptSettings = usePromptSettings()
  const model = useLLMStore((state) => state.model)
  const reasoningEffort = useLLMStore((state) => state.reasoningEffort)

  const request = useMemo<GenerateUnityDialogueRequest | null>(() => {
    if (!enabled) return null
    const settings = currentGraphGenerationSettings(sceneGeneration.maxContextTokens, model)
    return {
      ...settings,
      user_instructions: composeSceneInstructions(sceneGeneration.brief, instructions.trim() || OPENING_DEFAULT_INSTRUCTION),
      context_selections: sceneGeneration.contextSelections,
      npc_speaker_id: sceneGeneration.npcSpeakerId,
      player_character_id: sceneGeneration.playerCharacterId,
      narrative_tags: sceneGeneration.narrativeTags,
      author_profile: sceneGeneration.authorProfile,
      max_context_tokens: settings.max_context_tokens ?? GRAPH_AUTO_CONTEXT_TOKENS,
      choices_mode: settings.choices_mode ?? 'free',
      llm_model_identifier: model,
    } as GenerateUnityDialogueRequest
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, instructions, sceneGeneration, model, reasoningEffort, sceneSettings, promptSettings])

  const json = request ? JSON.stringify(request) : null
  const stableRequest = useMemo<GenerateUnityDialogueRequest | null>(() => (json ? (JSON.parse(json) as GenerateUnityDialogueRequest) : null), [json])
  return useEstimation({ type: 'opening', request: stableRequest })
}

/** Libellé du modèle de session, en capitales : « GPT-6.2 SOL ». */
export function useSessionModelLabel(): string {
  const model = useLLMStore((state) => state.model)
  const label = useLLMStore((state) => state.availableModels.find((m) => m.api_identifier === model)?.display_name)
  return (label ?? model).toUpperCase()
}

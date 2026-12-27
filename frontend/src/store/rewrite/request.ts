import type { RewriteSpanRequest } from '../../types/graph'
import { serializeDialogueNodesForApi } from '../../utils/dialoguePathContext'
import { currentGraphGenerationSettings } from '../../utils/graphGenerationSettings'
import type { ActiveRewrite } from '../../utils/rewriteModel'
import { useGraphStore } from '../graphStore'
import { useLLMStore } from '../llmStore'
import { resolveSceneAuthorProfile } from '../sceneProfileStore'
import { openSceneGeneration } from '../slices/sceneSlice'

/** Ce que reçoit le serveur, pour l'estimation comme pour la réécriture : la même scène, les mêmes réglages. */
export async function buildRewriteRequest(rewrite: ActiveRewrite): Promise<RewriteSpanRequest> {
  useGraphStore.getState().ensureSceneStored()
  const { scene, nodes } = useGraphStore.getState()
  const generation = openSceneGeneration({ scene, nodes }, rewrite.nodeId)
  const model = useLLMStore.getState().model || undefined
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  return {
    ...currentGraphGenerationSettings(generation.maxContextTokens, model),
    dialogue_id: rewrite.dialogueId,
    node_id: rewrite.nodeId,
    field: rewrite.field,
    ...(rewrite.field === 'choice' && rewrite.choiceKey ? { choice_id: rewrite.choiceKey } : {}),
    text: rewrite.baseText,
    start: rewrite.start,
    end: rewrite.end,
    instruction: rewrite.instruction,
    context_selections: generation.contextSelections,
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    llm_model_identifier: model,
    dialogue_nodes: serializeDialogueNodesForApi(nodes),
  }
}

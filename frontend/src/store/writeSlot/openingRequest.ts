/** Requête du job d'ouverture d'une scène vide (`/dialogues/generate/jobs`). */
import { useGraphStore } from '../graphStore'
import { useLLMStore } from '../llmStore'
import { openSceneGeneration } from '../slices/sceneSlice'
import { resolveSceneAuthorProfile } from '../sceneProfileStore'
import { openDialogueId } from '../utils/dialogueOrigin'
import type { GenerateUnityDialogueRequest } from '../../types/api'
import { composeSceneInstructions } from '../../utils/sceneSheet'
import { currentGraphGenerationSettings, GRAPH_AUTO_CONTEXT_TOKENS } from '../../utils/graphGenerationSettings'
import { OPENING_NODE_ID } from '../../utils/scriptPath'

/**
 * Requête de la première réplique d'une scène (job d'ouverture) : fiche de scène, Réglages, modèle de
 * session, et le dialogue ouvert pour rattacher l'appel au nœud créé.
 */
export async function buildOpeningRequest(instructions: string): Promise<GenerateUnityDialogueRequest> {
  const graph = useGraphStore.getState()
  graph.ensureSceneStored()
  const current = useGraphStore.getState()
  const generation = openSceneGeneration({ scene: current.scene, nodes: current.nodes }, OPENING_NODE_ID)
  const model = useLLMStore.getState().model
  const settings = currentGraphGenerationSettings(generation.maxContextTokens, model)
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  return {
    ...settings,
    user_instructions: composeSceneInstructions(generation.brief, instructions),
    context_selections: generation.contextSelections,
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    max_context_tokens: settings.max_context_tokens ?? GRAPH_AUTO_CONTEXT_TOKENS,
    choices_mode: settings.choices_mode ?? 'free',
    llm_model_identifier: model,
    reasoning_summary: 'auto',
    dialogue_id: openDialogueId(current),
  } as GenerateUnityDialogueRequest
}

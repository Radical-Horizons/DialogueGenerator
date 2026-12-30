/** Demande `generate-node` d'une suite, la même pour tout appelant. */
import type { ContextSelection } from '../../types/api'
import type { GenerateNodeRequest } from '../../types/graph'
import { withAntiDropClause } from '../../utils/contextDroppingOverlay'
import { serializeDialogueNodesForApi } from '../../utils/dialoguePathContext'
import { generateNodeParentContent, reopenTarget } from '../../utils/generationParentContent'
import { isTestOutcomeName } from '../../utils/graphChoiceLabels'
import { currentGraphGenerationSettings, withCallMaxChoices } from '../../utils/graphGenerationSettings'
import { composeSceneInstructions } from '../../utils/sceneSheet'
import { resolveSceneAuthorProfile } from '../sceneProfileStore'
import { openSceneGeneration } from '../slices/sceneSlice'
import { getAppliedTemplateLogFields, useTemplateSessionStore } from '../templateSessionStore'
import type { GraphState } from '../types/graphState'

/** La demande, avec ce qu'il faut pour poser sa réponse. */
export interface BuiltGenerateNodeRequest {
  request: GenerateNodeRequest
  contextSelections: ContextSelection
  llmModelIdentifier: string | undefined
  targetChoiceIndex: number | null
  generateAllChoices: boolean
  onBatchProgress: ((current: number, total: number) => void) | undefined
}

/**
 * Construit la demande d'une suite depuis `parentNodeId` : fiche de scène, Réglages, modèle de
 * session, réponse et issue visées. Partagée par `generateFromNode` (appel d'un bloc) et
 * l'emplacement à écrire (job diffusé, story 20.11 lot B) : même prompt des deux côtés.
 */
export async function buildGenerateNodeRequest(
  get: () => GraphState,
  parentNodeId: string,
  instructions: string,
  options: Record<string, unknown>,
): Promise<BuiltGenerateNodeRequest> {
  const state = get()
  const parentNode = state.nodes.find((n) => n.id === parentNodeId)
  if (!parentNode) {
    throw new Error(`Réplique parente ${parentNodeId} introuvable`)
  }

  // Variante (story 20.11 lot C) : la réponse qui mène à la réplique est remise ouverte, et la
  // réplique sort du dialogue envoyé, pour que le modèle réécrive cette suite sans la recopier.
  const reopenedNodeId = typeof options.reopen_node_id === 'string' ? options.reopen_node_id : null
  const normalizedContent = reopenedNodeId
    ? reopenTarget(generateNodeParentContent(state, parentNode), reopenedNodeId)
    : generateNodeParentContent(state, parentNode)

  // La fiche de scène est la seule source de PNJ, PJ, lieu, brief, fiches, tons et profil.
  get().ensureSceneStored()
  const generation = openSceneGeneration(
    { scene: get().scene, nodes: state.nodes },
    parentNodeId,
  )
  const contextSelections = generation.contextSelections
  // Plafond passé par l'appel (`null` = libre) : il l'emporte sur les Réglages.
  const callMaxChoices =
    'max_choices' in options
      ? typeof options.max_choices === 'number'
        ? options.max_choices
        : null
      : undefined
  const llmModelIdentifier =
    typeof options.llm_model_identifier === 'string'
      ? options.llm_model_identifier
      : undefined
  const targetChoiceIndex =
    typeof options.target_choice_index === 'number'
      ? options.target_choice_index
      : null
  const generateAllChoices = options.generate_all_choices === true
  const targetOutcome = isTestOutcomeName(options.target_outcome) ? options.target_outcome : undefined
  const onBatchProgress =
    typeof options.onBatchProgress === 'function'
      ? (options.onBatchProgress as (current: number, total: number) => void)
      : undefined

  const overlay = useTemplateSessionStore.getState().contextDroppingRulesOverlay
  const dialogueIdForCosts = state.dialogueMetadata.filename || undefined
  const dialogueNodesForApi = serializeDialogueNodesForApi(
    reopenedNodeId ? state.nodes.filter((n) => n.id !== reopenedNodeId) : state.nodes,
  )
  // Sans profil, aucune attente : l'envoi reste immédiat.
  const authorProfile = generation.authorProfileId
    ? await resolveSceneAuthorProfile(generation.authorProfileId)
    : undefined
  const request: GenerateNodeRequest = {
    parent_node_id: parentNodeId,
    parent_node_content: normalizedContent,
    user_instructions: withAntiDropClause(
      composeSceneInstructions(generation.brief, instructions),
      overlay,
    ),
    context_selections: contextSelections,
    ...withCallMaxChoices(
      currentGraphGenerationSettings(generation.maxContextTokens, llmModelIdentifier),
      callMaxChoices,
    ),
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
    narrative_tags: generation.narrativeTags,
    author_profile: authorProfile,
    llm_model_identifier: llmModelIdentifier,
    target_choice_index: targetChoiceIndex,
    ...(targetOutcome ? { target_outcome: targetOutcome } : {}),
    ...(reopenedNodeId ? { variant_of: reopenedNodeId } : {}),
    generate_all_choices: generateAllChoices,
    dialogue_id: dialogueIdForCosts,
    dialogue_nodes: dialogueNodesForApi,
    ...getAppliedTemplateLogFields(),
  }
  return {
    request,
    contextSelections,
    llmModelIdentifier,
    targetChoiceIndex,
    generateAllChoices,
    onBatchProgress,
  }
}

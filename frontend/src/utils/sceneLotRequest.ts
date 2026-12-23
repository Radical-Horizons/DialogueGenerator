/**
 * Requêtes de génération d'un lot : une par parent, et le corps commun (scène, tons, profil,
 * modèle, réglages de génération). Partagé par le lot de la sélection (FR88,
 * `useBatchGenerateFromNodes`) et le lot par emplacement (story 20.12, `sceneLotStore`).
 */
import type { Node } from 'reactflow'
import type { BatchGenerateParentSpec } from '../api/batchNodeGeneration'
import type { GenerateNodeRequest, GraphGenerationSettings } from '../types/graph'
import { useGraphStore } from '../store/graphStore'
import { useLLMStore } from '../store/llmStore'
import { effectiveSceneSheet, openSceneGeneration } from '../store/slices/sceneSlice'
import { resolveSceneAuthorProfile } from '../store/sceneProfileStore'
import { serializeDialogueNodesForApi } from './dialoguePathContext'
import { currentGraphGenerationSettings } from './graphGenerationSettings'
import { composeSceneInstructions, sceneAuthorProfileId, sceneTones } from './sceneSheet'
import { isTextCardsWorkingLayout } from './syncDocLayout'
import { withoutAbsentOutcomes } from './textCardGraph'

/** Parent tel que la vue le montre : sur les cartes, une suite vers une carte disparue est à écrire. */
export function shownParent(parentId: string): Node | undefined {
  const { nodes, layout } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === parentId)
  return node && isTextCardsWorkingLayout(layout)
    ? withoutAbsentOutcomes(node, new Set(nodes.map((n) => n.id)))
    : node
}

/** Contexte, PNJ, PJ et brief d'un parent du lot : ceux de la fiche de scène. */
export function sceneGenerationFor(parentId: string) {
  return openSceneGeneration(useGraphStore.getState(), parentId)
}

/** Requête d'un parent (sans cible : le serveur ajoute réponse et issue). */
export function buildParentSpec(parentId: string): BatchGenerateParentSpec | null {
  const node = shownParent(parentId)
  if (!node) return null
  const generation = sceneGenerationFor(parentId)
  return {
    parent_node_id: parentId,
    parent_node_content: { ...(node.data as Record<string, unknown>) },
    context_selections: generation.contextSelections as unknown as Record<string, unknown>,
    user_instructions: composeSceneInstructions(generation.brief, ''),
    npc_speaker_id: generation.npcSpeakerId,
    player_character_id: generation.playerCharacterId,
  }
}

export type SceneBatchCommonBody = GraphGenerationSettings & {
  narrative_tags?: string[]
  author_profile?: string
  dialogue_nodes: GenerateNodeRequest['dialogue_nodes']
  llm_model_identifier: string
}

/**
 * Corps commun à tous les parents : tons et profil du dialogue, nœuds de la scène, modèle
 * courant et réglages de génération (budget de contexte de la fiche du premier parent).
 */
export async function buildSceneBatchCommonBody(firstParentId: string | null): Promise<SceneBatchCommonBody> {
  const state = useGraphStore.getState()
  const sheet = effectiveSceneSheet(state)
  const tones = sceneTones(sheet)
  const maxContextTokens = firstParentId
    ? sceneGenerationFor(firstParentId).maxContextTokens
    : undefined
  return {
    narrative_tags: tones.length > 0 ? tones : undefined,
    author_profile: await resolveSceneAuthorProfile(sceneAuthorProfileId(sheet)),
    dialogue_nodes: serializeDialogueNodesForApi(state.nodes),
    llm_model_identifier: useLLMStore.getState().model,
    ...currentGraphGenerationSettings(maxContextTokens),
  }
}

/**
 * Nœuds envoyés au lot par emplacement : ceux du lot de la sélection, plus ce qui décide qu'un
 * emplacement est ouvert ou atteint (`nextNode`, fin voulue), que `services/scene_slots.py` lit.
 * `choiceId` aussi : le serveur en tire la `choice_key` qui retrouve la réponse à l'arrivée ; sans lui,
 * aucun résultat payé ne se pose.
 */
export function serializeSceneLotNodes(nodes: Node[]): GenerateNodeRequest['dialogue_nodes'] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  return serializeDialogueNodesForApi(nodes).map((snapshot) => {
    const data = (byId.get(snapshot.id)?.data ?? {}) as { nextNode?: unknown; choices?: unknown }
    const rawChoices = Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : []
    return {
      ...snapshot,
      ...(typeof data.nextNode === 'string' && data.nextNode ? { nextNode: data.nextNode } : {}),
      choices: snapshot.choices.map((choice, index) => {
        const raw = rawChoices[index]
        return {
          ...choice,
          ...(typeof raw?.choiceId === 'string' ? { choiceId: raw.choiceId } : {}),
          ...(raw?.intendedEnd === true ? { intendedEnd: true } : {}),
        }
      }),
    }
  })
}

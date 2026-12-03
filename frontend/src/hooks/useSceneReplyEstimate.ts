/**
 * Barre d'état d'une scène : nombre de fiches envoyées et tokens d'une réplique (story 20.5,
 * lot B). L'estimation porte sur une suite de la réplique d'ouverture, avec la fiche de scène
 * et le modèle de session : le prompt dépend surtout du contexte de la fiche, pas du parent.
 * Relancée au changement de scène, de fiche ou de modèle — jamais à la frappe ni au glisser.
 */
import { useEffect, useMemo, useState } from 'react'
import { estimateCost } from '../api/graph'
import { useGraphStore } from '../store/graphStore'
import { useLLMStore } from '../store/llmStore'
import type { ContextSelection } from '../types/api'
import type { EstimateCostRequest } from '../types/graph'
import { serializeDialogueNodesForApi } from '../utils/dialoguePathContext'
import { findPlaythroughStartNode } from '../utils/scenarioPlaythroughEngine'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../utils/sceneSheet'
import { useSceneGeneration } from './useSceneSheet'

export const SCENE_ESTIMATE_DEBOUNCE_MS = 400


const FICHE_KINDS = ['characters', 'locations', 'items', 'species', 'communities'] as const
/** Listes de la sélection qui citent une fiche du GDD sans mode entier / extrait. */
const OTHER_FICHE_LISTS = ['dialogues_examples', 'narrative_structures', 'chapters', 'scenes'] as const

/** Fiches GDD distinctes d'une sélection (une fiche en entier ou en extrait compte une fois). */
export function countContextFiches(selection: ContextSelection): number {
  const seen = new Set<string>()
  const add = (list: string, names: readonly unknown[] | undefined) => {
    for (const name of names ?? []) {
      if (typeof name === 'string' && name.trim()) seen.add(`${list}:${name.trim()}`)
    }
  }
  for (const kind of FICHE_KINDS) {
    add(kind, selection[`${kind}_full`])
    add(kind, selection[`${kind}_excerpt`])
  }
  for (const list of OTHER_FICHE_LISTS) add(list, selection[list])
  return seen.size
}

/** Le texte et la position des répliques n'entrent pas ici : ni frappe ni glisser ne relancent. */
function useOpeningNodeId(): string | null {
  const nodeIds = useGraphStore((s) => s.nodes.map((n) => `${n.id}|${n.type ?? ''}`).join(','))
  const edgeIds = useGraphStore((s) => s.edges.map((e) => `${e.source}>${e.target}`).join(','))
  return useMemo(() => {
    void nodeIds
    void edgeIds
    const { nodes, edges } = useGraphStore.getState()
    return findPlaythroughStartNode(nodes, edges)
  }, [nodeIds, edgeIds])
}

export interface SceneReplyEstimate {
  ficheCount: number
  /** Prompt + réponse d'une réplique ; `null` tant qu'inconnu ou en erreur. */
  tokensPerReply: number | null
}

export function useSceneReplyEstimate({ enabled }: { enabled: boolean }): SceneReplyEstimate {
  const openingId = useOpeningNodeId()
  const generation = useSceneGeneration(openingId)
  const model = useLLMStore((s) => s.model)
  const documentId = useGraphStore((s) => s.documentId)
  const ficheCount = useMemo(
    () => countContextFiches(generation.contextSelections),
    [generation.contextSelections],
  )

  // Signature de ce qui change le prompt de la fiche ; l'objet `generation` change à chaque
  // image d'un glisser (il dérive des nœuds), sa sérialisation non.
  const key = useMemo(
    () =>
      enabled && openingId
        ? JSON.stringify({
            documentId,
            openingId,
            model,
            selections: generation.contextSelections,
            npc: generation.npcSpeakerId,
            pc: generation.playerCharacterId,
            brief: generation.brief,
            tags: generation.narrativeTags,
            profile: generation.authorProfile,
          })
        : null,
    [enabled, openingId, documentId, model, generation],
  )

  const [result, setResult] = useState<{ key: string; tokens: number } | null>(null)

  useEffect(() => {
    if (!key) return
    const spec = JSON.parse(key) as {
      openingId: string
      model: string
      selections: ContextSelection
      npc?: string
      pc: string
      brief: string
      tags?: string[]
      profile?: string
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      const { nodes } = useGraphStore.getState()
      const opening = nodes.find((n) => n.id === spec.openingId)
      if (!opening) return
      const request: EstimateCostRequest = {
        parent_node_id: spec.openingId,
        parent_node_content: (opening.data ?? {}) as Record<string, unknown>,
        user_instructions: composeSceneInstructions(spec.brief, GRAPH_DEFAULT_REPLY_INSTRUCTION),
        context_selections: spec.selections as unknown as Record<string, unknown>,
        llm_model_identifier: spec.model,
        generate_all_choices: false,
        dialogue_nodes: serializeDialogueNodesForApi(nodes),
        npc_speaker_id: spec.npc,
        player_character_id: spec.pc,
        narrative_tags: spec.tags,
        author_profile: spec.profile,
      }
      estimateCost(request)
        .then((response) => {
          if (cancelled) return
          const tokens = (response.prompt_tokens ?? 0) + (response.completion_tokens ?? 0)
          setResult(tokens > 0 ? { key, tokens } : null)
        })
        .catch(() => {
          if (!cancelled) setResult(null)
        })
    }, SCENE_ESTIMATE_DEBOUNCE_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [key])

  return {
    ficheCount,
    tokensPerReply: key && result?.key === key ? result.tokens : null,
  }
}

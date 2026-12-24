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
import { chosenInSelection, pageKey } from '../utils/sceneSearch'
import { useSceneFicheStatus } from './useSceneFicheStatus'
import { useSceneGeneration } from './useSceneSheet'
import { graphGenerationSettings } from '../utils/graphGenerationSettings'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import type { SceneGenerationSettings } from '../utils/sceneGenerationSettings'

export const SCENE_ESTIMATE_DEBOUNCE_MS = 400


const FICHE_KINDS = ['characters', 'locations', 'items', 'species', 'communities'] as const
/** Listes de la sélection qui citent une fiche du GDD sans mode entier / extrait. */
const OTHER_FICHE_LISTS = ['dialogues_examples', 'narrative_structures', 'chapters', 'scenes'] as const

/**
 * Fiches GDD distinctes d'une sélection, choisies par la recherche comprises ; une fois chacune.
 * `missing` : ids (`pageKey`) absents du GDD, que la génération omet.
 */
export function countContextFiches(selection: ContextSelection, missing: ReadonlySet<string> = new Set()): number {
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
  return seen.size + chosenInSelection(selection).filter(({ id }) => !missing.has(pageKey(id))).length
}

/** Le texte et la position des répliques n'entrent pas ici : ni frappe ni glisser ne relancent. */
export function useOpeningNodeId(): string | null {
  const nodeIds = useGraphStore((s) => s.nodes.map((n) => `${n.id}|${n.type ?? ''}`).join(','))
  const edgeIds = useGraphStore((s) => s.edges.map((e) => `${e.source}>${e.target}`).join(','))
  return useMemo(() => {
    void nodeIds
    void edgeIds
    const { nodes, edges } = useGraphStore.getState()
    return findPlaythroughStartNode(nodes, edges)
  }, [nodeIds, edgeIds])
}

/** Ce qui fait le prompt d'une suite de la fiche : sa sérialisation est la clé de relance. */
export interface SceneRequestSpec {
  documentId: string | null
  parentId: string
  model: string
  effort: string
  budget?: number
  selections: ContextSelection
  npc?: string
  pc: string
  brief: string
  tags?: string[]
  profile?: string
  /** Réglages › Génération des scènes : leur changement relance estimation et aperçu. */
  scene?: SceneGenerationSettings
}

/** Requête d'estimation (et d'aperçu) d'une suite de `spec.parentId` ; `null` si le nœud a disparu. */
export function buildSceneEstimateRequest(spec: SceneRequestSpec): EstimateCostRequest | null {
  const { nodes } = useGraphStore.getState()
  const parent = nodes.find((n) => n.id === spec.parentId)
  if (!parent) return null
  return {
    parent_node_id: spec.parentId,
    parent_node_content: (parent.data ?? {}) as Record<string, unknown>,
    user_instructions: composeSceneInstructions(spec.brief, GRAPH_DEFAULT_REPLY_INSTRUCTION),
    context_selections: spec.selections as unknown as Record<string, unknown>,
    llm_model_identifier: spec.model,
    generate_all_choices: false,
    dialogue_nodes: serializeDialogueNodesForApi(nodes),
    npc_speaker_id: spec.npc,
    player_character_id: spec.pc,
    narrative_tags: spec.tags,
    author_profile: spec.profile,
    ...graphGenerationSettings({
      maxContextTokens: spec.budget,
      model: spec.model,
      reasoningEffort: spec.effort,
      scene: spec.scene,
    }),
  }
}

/**
 * Clé de relance d'une suite de `parentId` : change avec la fiche, le modèle, le budget et le
 * raisonnement, jamais à la frappe ni au glisser (l'objet de génération, lui, change à chaque image).
 */
export function useSceneRequestKey(enabled: boolean, parentId: string | null): string | null {
  const generation = useSceneGeneration(parentId)
  const model = useLLMStore((s) => s.model)
  const effort = useLLMStore((s) => s.reasoningEffort)
  const documentId = useGraphStore((s) => s.documentId)
  const scene = useSceneGenerationSettingsStore((s) => s.settings)
  return useMemo(() => {
    if (!enabled || !parentId) return null
    const spec: SceneRequestSpec = {
      documentId,
      parentId,
      model,
      effort,
      budget: generation.maxContextTokens,
      selections: generation.contextSelections,
      npc: generation.npcSpeakerId,
      pc: generation.playerCharacterId,
      brief: generation.brief,
      tags: generation.narrativeTags,
      profile: generation.authorProfile,
      scene,
    }
    return JSON.stringify(spec)
  }, [enabled, parentId, documentId, model, effort, generation, scene])
}

export interface SceneReplyEstimate {
  ficheCount: number
  /** Prompt + réponse d'une réplique ; `null` tant qu'inconnu ou en erreur. */
  tokensPerReply: number | null
}

export function useSceneReplyEstimate({ enabled }: { enabled: boolean }): SceneReplyEstimate {
  const openingId = useOpeningNodeId()
  const generation = useSceneGeneration(openingId)
  const { missing } = useSceneFicheStatus()
  const ficheCount = useMemo(
    () => countContextFiches(generation.contextSelections, missing),
    [generation.contextSelections, missing],
  )
  const key = useSceneRequestKey(enabled, openingId)

  const [result, setResult] = useState<{ key: string; tokens: number } | null>(null)

  useEffect(() => {
    if (!key) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      const request = buildSceneEstimateRequest(JSON.parse(key) as SceneRequestSpec)
      if (!request) return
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

/**
 * Sources « fiche de scène » des fonctions de la colonne Contexte reprises dans le tiroir
 * (story 20.25) : suggestions et optimisation lisent ce qu'envoie la génération du graphe et
 * écrivent dans la fiche, jamais dans le contexte global de la page Générer.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import * as contextAPI from '../../../api/context'
import { buildOptimizeContextRequest } from '../../../utils/buildContextOptimizeRequest'
import { GRAPH_AUTO_CONTEXT_TOKENS } from '../../../utils/graphGenerationSettings'
import { useGraphStore } from '../../../store/graphStore'
import { effectiveSceneSheet } from '../../../store/slices/sceneSlice'
import { mentionCatalogs, useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import {
  addMentionedEntry,
  applySelectionsToSheet,
  composeSceneInstructions,
  GRAPH_DEFAULT_REPLY_INSTRUCTION,
  sceneRefFor,
  type MentionCategory,
  type SceneGeneration,
} from '../../../utils/sceneSheet'
import type { SuggestionEntityType, SuggestionItem } from '../../../types/api'
import type { ContextSuggestionsSource } from '../../context/ContextSuggestionsPanel'
import type { ContextOptimizeSource } from '../../context/ContextOptimizeModal'

const CATEGORY_OF: Record<SuggestionEntityType, MentionCategory> = {
  character: 'characters',
  location: 'locations',
  item: 'items',
  species: 'species',
  community: 'communities',
}

/** Une fiche suggérée rejoint les fiches liées de la scène (PNJ, PJ, lieu et doublon ignorés). */
export function acceptSceneSuggestion(type: SuggestionEntityType, name: string): void {
  const category = CATEGORY_OF[type]
  const catalog = mentionCatalogs(useSceneCatalogStore.getState())[category]
  const { entryId } = sceneRefFor(name, catalog)
  useGraphStore
    .getState()
    .updateScene((sheet) => addMentionedEntry(sheet, category, name, entryId))
}

type Generation = SceneGeneration & { authorProfile: string | undefined }

/** Suggestions liées au PNJ, au PJ et au lieu de la fiche, sauf ce qu'elle envoie déjà. */
export function useSceneSuggestionsSource(generation: Generation, enabled: boolean): ContextSuggestionsSource {
  const triggers = useMemo(() => {
    const list: Array<[string, string]> = []
    if (generation.npcSpeakerId) list.push(['character', generation.npcSpeakerId])
    if (generation.playerCharacterId) list.push(['character', generation.playerCharacterId])
    const place = generation.contextSelections.scene_location?.lieu
    if (typeof place === 'string' && place) list.push(['location', place])
    return list
  }, [generation.npcSpeakerId, generation.playerCharacterId, generation.contextSelections])
  const key = useMemo(
    () => (enabled ? JSON.stringify({ triggers, selected: generation.contextSelections }) : null),
    [enabled, triggers, generation.contextSelections],
  )

  const [fetched, setFetched] = useState<SuggestionItem[]>([])
  const [ignored, setIgnored] = useState<string[]>([])

  useEffect(() => {
    if (!key) return
    const { triggers: wanted, selected } = JSON.parse(key) as {
      triggers: Array<[string, string]>
      selected: SceneGeneration['contextSelections']
    }
    let cancelled = false
    void Promise.allSettled(
      wanted.map(([type, name]) =>
        contextAPI.getSuggestions({ trigger_type: type, trigger_name: name, already_selected: selected }),
      ),
    ).then((results) => {
      if (cancelled) return
      const seen = new Set<string>()
      const merged: SuggestionItem[] = []
      for (const result of results) {
        if (result.status !== 'fulfilled') continue
        for (const item of result.value.suggestions) {
          const id = `${item.type}:${item.name}`
          if (seen.has(id)) continue
          seen.add(id)
          merged.push(item)
        }
      }
      setFetched(merged)
    })
    return () => {
      cancelled = true
    }
  }, [key])

  const suggestions = useMemo(
    () => fetched.filter((item) => !ignored.includes(`${item.type}:${item.name}`)),
    [fetched, ignored],
  )
  const ignore = useCallback((type: SuggestionEntityType, name: string) => {
    setIgnored((list) => [...list, `${type}:${name}`])
  }, [])
  const accept = useCallback(
    (type: SuggestionEntityType, name: string) => {
      acceptSceneSuggestion(type, name)
      ignore(type, name)
    },
    [ignore],
  )

  return useMemo(
    () => ({
      suggestions,
      acceptSuggestion: accept,
      ignoreSuggestion: ignore,
      acceptAllSuggestionsByType: (type) =>
        suggestions.filter((item) => item.type === type).forEach((item) => accept(type, item.name)),
      ignoreAllSuggestionsByType: (type) =>
        suggestions.filter((item) => item.type === type).forEach((item) => ignore(type, item.name)),
      emptyMessage: 'Aucune fiche liée au PNJ, au PJ ou au lieu qui manque à la scène.',
    }),
    [suggestions, accept, ignore],
  )
}

/** Optimisation sous le budget de la fiche ; appliquer = modes et retraits dans la fiche. */
export function useSceneOptimizeSource(generation: Generation): ContextOptimizeSource {
  return useMemo(
    () => ({
      selections: generation.contextSelections,
      buildRequest: () => ({
        ...buildOptimizeContextRequest(),
        context_selections: generation.contextSelections,
        user_instructions: composeSceneInstructions(generation.brief, GRAPH_DEFAULT_REPLY_INSTRUCTION),
        npc_speaker_id: generation.npcSpeakerId,
        max_context_tokens: generation.maxContextTokens ?? GRAPH_AUTO_CONTEXT_TOKENS,
        author_profile: generation.authorProfile,
        narrative_tags: generation.narrativeTags,
      }),
      apply: (proposed) =>
        useGraphStore.getState().updateScene((sheet) => applySelectionsToSheet(sheet, proposed)),
      snapshot: () => {
        const before = effectiveSceneSheet(useGraphStore.getState())
        return () => useGraphStore.getState().updateScene(() => before)
      },
    }),
    [generation],
  )
}

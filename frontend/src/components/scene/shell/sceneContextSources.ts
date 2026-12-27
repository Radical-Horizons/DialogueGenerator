/**
 * Sources « fiche de scène » des outils du tiroir Contexte (story 20.25) : suggestions et optimisation lisent ce qu'envoie la génération du graphe et
 * écrivent dans la fiche.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import * as contextAPI from '../../../api/context'
import { useGraphStore } from '../../../store/graphStore'
import { effectiveSceneSheet } from '../../../store/slices/sceneSlice'
import { mentionCatalogs, useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import {
  addMentionedEntry,
  applySelectionsToSheet,
  sceneRefFor,
  type MentionCategory,
} from '../../../utils/sceneSheet'
import { speakerKey } from '../../../utils/sceneDramatis'
import { listFiches, sceneDroppedFiches } from '../../../utils/sceneFicheChoices'
import { chosenInSelection } from '../../../utils/sceneSearch'
import type { ContextSelection, EntityTypeStr, SuggestionEntityType, SuggestionItem } from '../../../types/api'
import type { ContextSuggestionsSource } from '../../context/ContextSuggestionsPanel'
import type { ContextOptimizeSource } from '../../context/optimize/useContextOptimization'
import { buildSceneOptimizeRequest, sceneContextCap, type SceneGenerationWithVoice } from './sceneOptimizeRequest'

const CATEGORY_OF: Record<SuggestionEntityType, MentionCategory> = {
  character: 'characters',
  location: 'locations',
  item: 'items',
  species: 'species',
  community: 'communities',
}

/**
 * Les fiches suggérées rejoignent les fiches liées de la scène (PNJ, PJ, lieu et doublon
 * ignorés), en une seule écriture : « Accepter tout » = un seul pas d'annulation.
 */
export function acceptSceneSuggestions(type: SuggestionEntityType, names: string[]): void {
  if (names.length === 0) return
  const category = CATEGORY_OF[type]
  const catalog = mentionCatalogs(useSceneCatalogStore.getState())[category]
  useGraphStore.getState().updateScene((sheet) =>
    names.reduce(
      (current, name) => addMentionedEntry(current, category, name, sceneRefFor(name, catalog).entryId),
      sheet,
    ),
  )
}

/** Suggestions liées au PNJ, au PJ et au lieu de la fiche, sauf ce qu'elle envoie déjà et ce que l'auteur a écarté. */
export function useSceneSuggestionsSource(generation: SceneGenerationWithVoice, enabled: boolean): ContextSuggestionsSource {
  const triggers = useMemo(() => {
    const list: Array<[EntityTypeStr, string]> = []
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
      triggers: Array<[EntityTypeStr, string]>
      selected: ContextSelection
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

  const scene = useGraphStore((s) => s.scene)
  const settled = useMemo(
    () =>
      new Set(
        [...chosenInSelection(generation.contextSelections), ...listFiches(sceneDroppedFiches(scene))].map(
          (fiche) => `${fiche.type}:${speakerKey(fiche.name)}`,
        ),
      ),
    [generation.contextSelections, scene],
  )
  const suggestions = useMemo(
    () =>
      fetched.filter(
        (item) =>
          !ignored.includes(`${item.type}:${item.name}`) &&
          !settled.has(`${CATEGORY_OF[item.type]}:${speakerKey(item.name)}`),
      ),
    [fetched, ignored, settled],
  )
  const ignoreAll = useCallback((type: SuggestionEntityType, names: string[]) => {
    setIgnored((list) => [...list, ...names.map((name) => `${type}:${name}`)])
  }, [])
  const acceptAll = useCallback(
    (type: SuggestionEntityType, names: string[]) => {
      acceptSceneSuggestions(type, names)
      ignoreAll(type, names)
    },
    [ignoreAll],
  )
  const namesOf = useCallback(
    (type: SuggestionEntityType) => suggestions.filter((item) => item.type === type).map((item) => item.name),
    [suggestions],
  )

  return useMemo(
    () => ({
      suggestions,
      acceptSuggestion: (type, name) => acceptAll(type, [name]),
      ignoreSuggestion: (type, name) => ignoreAll(type, [name]),
      acceptAllSuggestionsByType: (type) => acceptAll(type, namesOf(type)),
      ignoreAllSuggestionsByType: (type) => ignoreAll(type, namesOf(type)),
      emptyMessage: 'Aucune fiche liée au PNJ, au PJ ou au lieu qui manque à la scène.',
    }),
    [suggestions, acceptAll, ignoreAll, namesOf],
  )
}

/** Optimisation sous le budget de la fiche ; appliquer = modes et retraits dans la fiche. */
export function useSceneOptimizeSource(generation: SceneGenerationWithVoice): ContextOptimizeSource {
  return useMemo(
    () => ({
      selections: generation.contextSelections,
      maxTokens: sceneContextCap(generation),
      buildRequest: () => buildSceneOptimizeRequest(generation),
      apply: (proposed) =>
        useGraphStore.getState().updateScene((sheet) => applySelectionsToSheet(sheet, proposed)),
      // Annuler ne rend que les fiches liées : budget, brief ou PNJ modifiés entre-temps restent.
      snapshot: () => {
        const { linkedEntries } = effectiveSceneSheet(useGraphStore.getState())
        return () => useGraphStore.getState().updateScene((sheet) => ({ ...sheet, linkedEntries }))
      },
    }),
    [generation],
  )
}

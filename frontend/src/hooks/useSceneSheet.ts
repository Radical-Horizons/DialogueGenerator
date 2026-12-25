/**
 * Fiche de scène du dialogue ouvert, côté composants : enregistrée ou déduite.
 */
import { useCallback, useEffect, useMemo } from 'react'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { mentionNames, useSceneCatalogStore } from '../store/sceneCatalogStore'
import { useSceneProfileStore } from '../store/sceneProfileStore'
import type { GddCatalogEntry } from '../utils/gddEntityNames'
import { sameJson } from '../utils/sameJson'
import { sameNodeContentOr } from '../utils/reuseUnchanged'
import {
  buildSceneGeneration,
  effectiveSheetOf,
  type SceneGeneration,
  type SceneSheet,
} from '../utils/sceneSheet'

let contentNodes: Node[] | null = null

/**
 * Les nœuds, inchangés tant que seules leurs positions bougent : fiche et compte de mots ne lisent
 * que leur texte, et les refaire à 500 répliques faisait sauter une image au lâcher d'une carte et
 * au retour de l'enregistrement, qui remplace `document` (20.8).
 * Au niveau du module : les abonnés partagent la même liste, donc la même déduction.
 */
export function selectContentNodes(state: { nodes: Node[] }): Node[] {
  contentNodes = sameNodeContentOr(contentNodes, state.nodes)
  return contentNodes
}

type SheetSource = { scene: SceneSheet | null; nodes: Node[] }

let deduced: { stored: SceneSheet | null; nodes: Node[]; characters: GddCatalogEntry[]; sheet: SceneSheet } | null = null

/**
 * La fiche, la même tant que son contenu ne change pas. Enregistrée, elle ne lit pas les nœuds.
 * Déduite, elle dépend du texte (le PJ est celui que les répliques nomment le plus) : une frappe la
 * recalcule, et ne redessine ses abonnés que si la distribution change.
 */
function selectSceneSheet(state: SheetSource, characters: GddCatalogEntry[]): SceneSheet {
  const stored = state.scene
  if (stored && !stored.castDeduced) return stored
  const nodes = selectContentNodes(state)
  if (deduced && deduced.stored === stored && deduced.nodes === nodes && deduced.characters === characters) {
    return deduced.sheet
  }
  const next = effectiveSheetOf(stored, nodes, characters)
  const sheet = deduced && sameJson(deduced.sheet, next) ? deduced.sheet : next
  deduced = { stored, nodes, characters, sheet }
  return sheet
}

export function useSceneSheet(): { sheet: SceneSheet; isDeduced: boolean } {
  const characters = useSceneCatalogStore((state) => state.characters)
  const sheet = useGraphStore(useCallback((state: SheetSource) => selectSceneSheet(state, characters), [characters]))
  const isDeduced = useGraphStore((state) => !state.scene || state.scene.castDeduced === true)
  return { sheet, isDeduced }
}

/** Ce qu'enverrait une génération partant de ce nœud (estimations, résumés). */
export function useSceneGeneration(
  parentNodeId: string | null | undefined,
): SceneGeneration & { authorProfile: string | undefined } {
  const characters = useSceneCatalogStore((state) => state.characters)
  const items = useSceneCatalogStore((state) => state.items)
  const places = useSceneCatalogStore((state) => state.places)
  const species = useSceneCatalogStore((state) => state.species)
  const communities = useSceneCatalogStore((state) => state.communities)
  // Comme la fiche : recalculée à la frappe (PNJ et PJ peuvent se lire dans le dialogue), le même
  // objet tant que la génération serait la même.
  const selectGeneration = useMemo(() => {
    const names = mentionNames({ characters, places, items, species, communities })
    let seen: { sheet: SceneSheet; nodes: Node[]; generation: SceneGeneration } | null = null
    return (state: SheetSource): SceneGeneration => {
      const sheet = selectSceneSheet(state, characters)
      const nodes = selectContentNodes(state)
      if (seen && seen.sheet === sheet && seen.nodes === nodes) return seen.generation
      const next = buildSceneGeneration({ sheet, nodes, parentNodeId, characters, mentionNames: names })
      seen = { sheet, nodes, generation: seen && sameJson(seen.generation, next) ? seen.generation : next }
      return seen.generation
    }
  }, [parentNodeId, characters, places, items, species, communities])
  const generation = useGraphStore(selectGeneration)

  const profileId = generation.authorProfileId
  const loadVoices = useSceneProfileStore((state) => state.load)
  useEffect(() => {
    if (profileId) void loadVoices()
  }, [profileId, loadVoices])
  const authorProfile = useSceneProfileStore(
    (state) => state.voices.find((voice) => voice.id === profileId)?.content.trim() || undefined,
  )

  return useMemo(() => ({ ...generation, authorProfile }), [generation, authorProfile])
}

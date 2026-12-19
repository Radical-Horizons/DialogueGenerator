/**
 * Fiche de scène du dialogue ouvert, côté composants : enregistrée ou déduite.
 */
import { useEffect, useMemo } from 'react'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { mentionNames, useSceneCatalogStore } from '../store/sceneCatalogStore'
import { useSceneProfileStore } from '../store/sceneProfileStore'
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

export function useSceneSheet(): { sheet: SceneSheet; isDeduced: boolean } {
  const stored = useGraphStore((state) => state.scene)
  const nodes = useGraphStore(selectContentNodes)
  const characters = useSceneCatalogStore((state) => state.characters)
  const sheet = useMemo(
    () => effectiveSheetOf(stored, nodes, characters),
    [stored, nodes, characters],
  )
  return { sheet, isDeduced: !stored || stored.castDeduced === true }
}

/** Ce qu'enverrait une génération partant de ce nœud (estimations, résumés). */
export function useSceneGeneration(
  parentNodeId: string | null | undefined,
): SceneGeneration & { authorProfile: string | undefined } {
  const { sheet } = useSceneSheet()
  const nodes = useGraphStore(selectContentNodes)
  const characters = useSceneCatalogStore((state) => state.characters)
  const items = useSceneCatalogStore((state) => state.items)
  const places = useSceneCatalogStore((state) => state.places)
  const species = useSceneCatalogStore((state) => state.species)
  const communities = useSceneCatalogStore((state) => state.communities)
  const generation = useMemo(
    () =>
      buildSceneGeneration({
        sheet,
        nodes,
        parentNodeId,
        characters,
        mentionNames: mentionNames({ characters, places, items, species, communities }),
      }),
    [sheet, nodes, parentNodeId, characters, places, items, species, communities],
  )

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

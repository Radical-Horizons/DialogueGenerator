/**
 * Scènes que l'Accueil affiche : recherche, filtres et tri de `sceneHomeStore` sur le listing chargé, plus les scènes
 * que la recherche plein texte du serveur trouve. Un filtre dont la valeur a disparu du listing est levé.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listCollections } from '../../../../api/collections'
import { searchUnityDialogues } from '../../../../api/dialogueSearch'
import { useSceneHomeStore } from '../../../../store/sceneHomeStore'
import type { UnityDialogueMetadata } from '../../../../types/api'
import { compareDialogueListEntries, type DialogueSizeAccessor } from '../../../../utils/dialogueListSort'
import { normalizeDialogueFilenameKey } from '../../../../utils/formatDialogueTitle'
import {
  filterScenes,
  liftVanishedFilters,
  sceneAuthorOptions,
  sceneCharacterOptions,
  sceneStateCounts,
} from '../../../../utils/sceneHomeFilters'

const COLLECTIONS_QUERY_KEY = ['scene-home', 'collections'] as const
/** Même anti-rebond que la recherche plein texte de la liste des dialogues. */
const SEARCH_DEBOUNCE_MS = 300

/** « Plus longues / plus courtes » : les répliques que montre la ligne. */
const sceneSize: DialogueSizeAccessor = (scene) => scene.reply_count ?? scene.node_count

/** Collections du compte ; `null` tant qu'elles ne sont pas lues, en échec, ou pour l'invité. */
function useCollections(enabled: boolean) {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: COLLECTIONS_QUERY_KEY, queryFn: listCollections, enabled, retry: false })
  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: COLLECTIONS_QUERY_KEY }),
    [queryClient],
  )
  return {
    collections: query.isError ? null : (query.data ?? null),
    settled: query.isSuccess || query.isError,
    refresh,
  }
}

/** Recherche plein texte du serveur, après l'anti-rebond. */
function useServerSearch(rawQuery: string, enabled: boolean) {
  const query = rawQuery.trim()
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(query), SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [query])
  const search = useQuery({
    queryKey: ['scene-home', 'search', debounced],
    queryFn: () => searchUnityDialogues(debounced),
    enabled: enabled && debounced !== '',
    retry: false,
  })
  // En échec, ou pour une autre requête que celle tapée, le filtre local reste seul juge.
  const foundIds = useMemo(
    () =>
      search.data && debounced === query
        ? new Set(search.data.document_ids.map((id) => normalizeDialogueFilenameKey(id)))
        : null,
    [search.data, debounced, query],
  )
  return { foundIds, pending: query !== '' && (debounced !== query || search.isFetching) }
}

/** `withCollections` : faux pour l'invité, à qui les collections sont fermées. */
export function useShownScenes(scenes: UnityDialogueMetadata[] | null, withCollections: boolean) {
  const filters = useSceneHomeStore((s) => s.filters)
  const sort = useSceneHomeStore((s) => s.sort)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const hasList = Boolean(scenes && scenes.length > 0)
  const { collections, settled: collectionsSettled, refresh: refreshCollections } = useCollections(hasList && withCollections)
  const { foundIds, pending: searchPending } = useServerSearch(filters.query, hasList)

  const collectionMembers = useMemo(() => {
    const active = collections?.find((c) => c.id === filters.collectionId)
    return active ? new Set(active.dialogue_ids.map((id) => normalizeDialogueFilenameKey(id))) : null
  }, [collections, filters.collectionId])
  const shown = useMemo(
    () =>
      scenes
        ? filterScenes(scenes, filters, { searchIds: foundIds, collectionMembers }).sort(
            compareDialogueListEntries(sort, sceneSize),
          )
        : [],
    [scenes, filters, foundIds, collectionMembers, sort],
  )

  const characters = useMemo(() => (scenes ? sceneCharacterOptions(scenes) : []), [scenes])
  const authors = useMemo(() => (scenes ? sceneAuthorOptions(scenes) : []), [scenes])
  const counts = useMemo(() => sceneStateCounts(scenes ?? []), [scenes])
  useEffect(() => {
    if (!scenes) return
    const patch = liftVanishedFilters(useSceneHomeStore.getState().filters, {
      collectionIds: collectionsSettled ? (collections ?? []).map((c) => c.id) : null,
      characters: characters.map((c) => c.value),
      authors: authors.map((a) => a.value),
    })
    if (patch) setFilters(patch)
  }, [scenes, collections, collectionsSettled, characters, authors, setFilters])

  return {
    shown,
    /** Recherche du serveur en attente : son résultat peut encore ajouter des scènes. */
    searchPending,
    collections,
    collectionsSettled,
    refreshCollections,
    /** Choix et comptes de la barre « Filtrer et trier », sur toute la liste. */
    filterOptions: { collections, characters, authors, counts },
  }
}

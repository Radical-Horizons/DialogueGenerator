/**
 * Liste des scènes. L'enveloppe la charge et n'en garde que la scène ouverte (`useOpenSceneEntry`) ;
 * le classeur et l'Accueil la montrent entière (`SceneListViews`). Relue après un enregistrement, elle a une nouvelle
 * date de modification : le classeur se redessine, pas l'enveloppe ni la vue ouverte.
 */
import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import type { SampleSceneListing, UnityDialogueListResponse, UnityDialogueMetadata } from '../../../types/api'
import { isRetrying, useQueryFailure } from '../../../hooks/useHeldFailure'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { SCENE_BINDER_QUERY_KEY } from '../../../utils/sceneBinderQuery'
import { isSampleScene } from '../../../utils/sampleScene'
import { isSameScene } from '../../../utils/sceneRoute'

const LIST_QUERY = {
  queryKey: SCENE_BINDER_QUERY_KEY,
  queryFn: () => unityDialoguesAPI.listUnityDialogues(),
}

export interface OpenSceneEntry {
  filename: string
  title: string
  replyCount: number | null
}

export interface OpenSceneQuery {
  /** `null` : liste pas encore lue, ou scène absente de la liste. */
  entry: OpenSceneEntry | null
  isLoading: boolean
  /** Phrase de l'échec de lecture de la liste, tenue pendant le réessai : la scène ouverte sans elle le reste. */
  failure: string | null
  retrying: boolean
  retry: () => void
}

export function useOpenSceneEntry(sceneId: string | null): OpenSceneQuery {
  const select = useCallback(
    ({ dialogues, sample }: UnityDialogueListResponse): OpenSceneEntry | null => {
      if (sample && isSampleScene(sceneId)) {
        return { filename: sample.document_id, title: sample.title, replyCount: sample.reply_count }
      }
      const entry = sceneId ? dialogues.find((scene) => isSameScene(scene.filename, sceneId)) : undefined
      if (!entry) return null
      return {
        filename: entry.filename,
        title: getDialogueDisplayTitle(entry),
        replyCount: typeof entry.reply_count === 'number' ? entry.reply_count : null,
      }
    },
    [sceneId],
  )
  const query = useQuery({ ...LIST_QUERY, select })
  const { data, isLoading, refetch } = query
  const failure = useQueryFailure("Les scènes n'ont pas pu être lues", query)
  return {
    entry: data ?? null,
    isLoading,
    failure,
    retrying: isRetrying(query),
    retry: () => void refetch(),
  }
}

/** La liste que l'enveloppe a chargée : la lire ne la redemande pas. */
export function useLoadedScenes(): UnityDialogueMetadata[] | null {
  return useQuery({ ...LIST_QUERY, enabled: false }).data?.dialogues ?? null
}

/** Scène d'exemple, à part de la liste : ni comptée, ni filtrée, ni sélectionnée. */
export function useLoadedSample(): SampleSceneListing | null {
  return useQuery({ ...LIST_QUERY, enabled: false }).data?.sample ?? null
}

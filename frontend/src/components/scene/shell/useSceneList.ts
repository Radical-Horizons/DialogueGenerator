/**
 * Liste des scènes. L'enveloppe la charge et n'en garde que la scène ouverte (`useOpenSceneEntry`) ;
 * le classeur et l'Accueil la montrent entière (`SceneListViews`). Relue après un enregistrement, elle a une nouvelle
 * date de modification : le classeur se redessine, pas l'enveloppe ni la vue ouverte.
 */
import { useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import type { UnityDialogueListResponse, UnityDialogueMetadata } from '../../../types/api'
import { failureMessage } from '../../../types/errors'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { SCENE_BINDER_QUERY_KEY } from '../../../utils/sceneBinderQuery'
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
  /** Phrase de l'échec de lecture de la liste ; `null` sans échec. */
  failure: string | null
  retry: () => void
}

export function useOpenSceneEntry(sceneId: string | null): OpenSceneQuery {
  const select = useCallback(
    ({ dialogues }: UnityDialogueListResponse): OpenSceneEntry | null => {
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
  const { data, isLoading, isError, error, refetch } = useQuery({ ...LIST_QUERY, select })
  return {
    entry: data ?? null,
    isLoading,
    failure: isError ? failureMessage("Les scènes n'ont pas pu être lues", error) : null,
    retry: () => void refetch(),
  }
}

/** La liste que l'enveloppe a chargée : la lire ne la redemande pas. */
export function useLoadedScenes(): UnityDialogueMetadata[] | null {
  return useQuery({ ...LIST_QUERY, enabled: false }).data?.dialogues ?? null
}

/**
 * Versions de la scène ouverte (story 10.5) : liste relue à chaque enregistrement du document (lui
 * seul en crée), contenu lu à la demande. Un contenu ne change jamais : il se garde en cache.
 */
import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getSceneVersion, isUnreadableVersion, listSceneVersions, nameSceneVersion } from '../../../api/sceneVersions'
import { useGraphViewStore } from '../../../store/graphViewStore'
import type { SceneVersionItem, SceneVersionList } from '../../../types/sceneVersions'

const EMPTY: SceneVersionList = { current: null, versions: [] }
const listKey = (documentId: string | null) => ['scene-versions', documentId] as const

function isMissingDocument(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 404
}

export function useSceneVersionList(documentId: string | null) {
  const queryClient = useQueryClient()
  const documentSaved = useGraphViewStore((s) => s.documentSaved)
  useEffect(() => {
    if (documentSaved) void queryClient.invalidateQueries({ queryKey: listKey(documentId) })
  }, [documentSaved, documentId, queryClient])

  const query = useQuery({
    queryKey: listKey(documentId),
    queryFn: async () => {
      try {
        return await listSceneVersions(documentId as string)
      } catch (error) {
        // Scène jamais enregistrée : rien à lister, pas un échec.
        if (isMissingDocument(error)) return EMPTY
        throw error
      }
    },
    enabled: documentId !== null,
    // Un autre onglet a pu en garder ou en nommer une.
    refetchOnMount: 'always',
    retry: false,
  })

  const rename = async (version: SceneVersionItem, name: string | null): Promise<void> => {
    const named = await nameSceneVersion(documentId as string, version.id, name)
    queryClient.setQueryData<SceneVersionList>(listKey(documentId), (list) =>
      list ? { ...list, versions: list.versions.map((item) => (item.id === named.id ? named : item)) } : list,
    )
  }

  return { list: query.data ?? null, failed: query.isError && !query.data, retry: () => void query.refetch(), rename }
}

export function useSceneVersionContent(documentId: string | null, versionId: string | null) {
  const query = useQuery({
    queryKey: ['scene-version', documentId, versionId],
    queryFn: () => getSceneVersion(documentId as string, versionId as string),
    enabled: documentId !== null && versionId !== null,
    staleTime: Infinity,
    retry: false,
  })
  return {
    content: query.data ?? null,
    broken: query.isError && isUnreadableVersion(query.error),
    failed: query.isError && !isUnreadableVersion(query.error),
    retry: () => void query.refetch(),
  }
}

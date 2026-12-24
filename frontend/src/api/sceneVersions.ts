/** Client des versions de la scène (story 10.5). Aucune route ne crée, ne supprime ni ne restaure. */
import apiClient from './client'
import { API_TIMEOUTS } from '../constants'
import type { SceneVersionItem, SceneVersionList, SceneVersionResponse } from '../types/sceneVersions'

/** Fichier de version absent ou abîmé (422). */
export const SCENE_VERSION_UNREADABLE = 'SCENE_VERSION_UNREADABLE'

const versionsPath = (documentId: string) => `/api/v1/documents/${encodeURIComponent(documentId)}/versions`

export async function listSceneVersions(documentId: string): Promise<SceneVersionList> {
  const response = await apiClient.get<SceneVersionList>(versionsPath(documentId), {
    timeout: API_TIMEOUTS.DOCUMENT_IO,
  })
  return response.data
}

export async function getSceneVersion(documentId: string, versionId: string): Promise<SceneVersionResponse> {
  const response = await apiClient.get<SceneVersionResponse>(
    `${versionsPath(documentId)}/${encodeURIComponent(versionId)}`,
    { timeout: API_TIMEOUTS.DOCUMENT_IO },
  )
  return response.data
}

/** Nom vide ou `null` : la version reprend le libellé de son origine. */
export async function nameSceneVersion(
  documentId: string,
  versionId: string,
  name: string | null,
): Promise<SceneVersionItem> {
  const response = await apiClient.patch<SceneVersionItem>(
    `${versionsPath(documentId)}/${encodeURIComponent(versionId)}`,
    { name },
    { timeout: API_TIMEOUTS.DOCUMENT_IO },
  )
  return response.data
}

export function isUnreadableVersion(error: unknown): boolean {
  const code = (error as { response?: { data?: { error?: { code?: string } } } } | null)?.response?.data?.error?.code
  return code === SCENE_VERSION_UNREADABLE
}

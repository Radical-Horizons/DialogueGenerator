/**
 * Client des sauvegardes (story 10.3, R4) : `/api/v1/scene-backups`. Invité : 403.
 * Récupérer ne remplace jamais une scène présente ; la réponse dit ce que le serveur a fait.
 */
import apiClient from './client'
import { API_TIMEOUTS } from '../constants'

const BASE = '/api/v1/scene-backups'

export const SCENE_BACKUPS_QUERY_KEY = ['scene-backups'] as const

export interface SceneArchive {
  id: string
  created_at: string
  size_bytes: number
  /** Faux : archive abîmée, qui reste sur le serveur. */
  readable: boolean
  scene_count: number | null
  unreadable_scene_count: number
  /** Faux : les scènes seules, sans comptes, templates ni images (archives d'avant le 26/12/2026). */
  has_author_data: boolean
  kept_as: 'daily' | 'monthly' | null
}

export interface SceneBackupRemote {
  /** `off` : jamais réglée ; `missing` : de même, en production. */
  status: 'off' | 'missing' | 'pending' | 'sending' | 'sent' | 'failed'
  at: string | null
  reason: string | null
}

export interface SceneBackups {
  /** De la plus récente à la plus ancienne. */
  archives: SceneArchive[]
  late: boolean
  /** `null` : aucune archive lisible. */
  late_days: number | null
  failure: string | null
  running: boolean
  remote: SceneBackupRemote
}

export interface ArchivedScene {
  document_id: string
  title: string
  reply_count: number
  version_count: number
  readable: boolean
  updated_at: string
  on_server: boolean
}

export interface SceneRecovery {
  outcome: 'recreated' | 'version_added'
  version_name: string
  /** Faux : propriétaire inconnu du serveur (compte disparu ou jamais eu), la scène est au compte qui récupère. */
  owner_kept: boolean
  can_open: boolean
}

const archivePath = (archiveId: string) => `${BASE}/${encodeURIComponent(archiveId)}`

export async function getSceneBackups(): Promise<SceneBackups> {
  const { data } = await apiClient.get<SceneBackups>(BASE, { timeout: API_TIMEOUTS.DOCUMENT_IO })
  return data
}

/** Sauvegarde tout de suite ; pendant une autre, rend son résultat. */
export async function createSceneBackup(): Promise<SceneArchive> {
  const { data } = await apiClient.post<SceneArchive>(BASE, undefined, {
    timeout: API_TIMEOUTS.SCENE_BACKUP,
  })
  return data
}

export async function getArchivedScenes(archiveId: string): Promise<ArchivedScene[]> {
  const { data } = await apiClient.get<{ scenes: ArchivedScene[] }>(`${archivePath(archiveId)}/scenes`, {
    timeout: API_TIMEOUTS.DOCUMENT_IO,
  })
  return data.scenes
}

export async function downloadSceneArchive(archiveId: string): Promise<Blob> {
  const { data } = await apiClient.get<Blob>(`${archivePath(archiveId)}/download`, {
    responseType: 'blob',
    timeout: API_TIMEOUTS.SCENE_BACKUP,
  })
  return data
}

export async function recoverArchivedScene(archiveId: string, documentId: string): Promise<SceneRecovery> {
  const { data } = await apiClient.post<SceneRecovery>(
    `${archivePath(archiveId)}/scenes/${encodeURIComponent(documentId)}/recover`,
    undefined,
    { timeout: API_TIMEOUTS.DOCUMENT_IO },
  )
  return data
}

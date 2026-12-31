/**
 * API client du vocabulaire Alteir et des guides narratifs : synchronisation et comptes.
 */
import apiClient from './client'

export interface VocabularySyncResponse {
  success: boolean
  terms_count: number
  last_sync: string | null
  error: string | null
}

export interface NarrativeGuidesSyncResponse {
  success: boolean
  dialogue_guide_length: number
  narrative_guide_length: number
  last_sync: string | null
  error: string | null
}

export interface VocabularyStatsResponse {
  total: number
  by_popularité: Record<string, number>
  /** Dernière synchronisation du vocabulaire ; `null` : jamais faite. */
  last_sync: string | null
  /** Celle des guides, la plus ancienne des deux ; `null` : l'un ne l'a jamais été. */
  guides_last_sync: string | null
  /** Faux : le serveur n'a pas de token Notion. */
  token_configured: boolean
}

/** Ce que le prompt reçoit d'un guide. */
export interface NarrativeGuideStatus {
  label: string
  synchronized: boolean
  sent: string[]
  /** Titres attendus que la page Notion n'a plus : rien n'est envoyé à leur place. */
  missing: string[]
}

/**
 * Synchronise le vocabulaire depuis Notion.
 */
export async function syncVocabulary(): Promise<VocabularySyncResponse> {
  const response = await apiClient.post<VocabularySyncResponse>(
    '/api/vocabulary/sync'
  )
  return response.data
}

/**
 * Compte les termes du vocabulaire, au total et par niveau de popularité.
 */
export async function getVocabularyStats(): Promise<VocabularyStatsResponse> {
  const response = await apiClient.get<VocabularyStatsResponse>(
    '/api/vocabulary/stats'
  )
  return response.data
}

/**
 * Lit, par guide, les titres envoyés au modèle et ceux qui manquent.
 */
export async function getNarrativeGuidesStatus(): Promise<NarrativeGuideStatus[]> {
  const response = await apiClient.get<{ guides: NarrativeGuideStatus[] }>('/api/narrative-guides/status')
  return response.data.guides
}

/**
 * Synchronise les guides narratifs depuis Notion.
 */
export async function syncNarrativeGuides(): Promise<NarrativeGuidesSyncResponse> {
  const response = await apiClient.post<NarrativeGuidesSyncResponse>(
    '/api/narrative-guides/sync'
  )
  return response.data
}

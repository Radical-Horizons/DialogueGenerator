/**
 * Client de l'écran « Fiches du GDD » (story 20.25, lot B) : liste, détail, synchro d'une fiche.
 */
import { API_TIMEOUTS } from '../constants'
import apiClient from './client'
import type {
  GddFicheDetail,
  GddFichesListResponse,
  GddFichesSearchResponse,
  GddSyncEntityResponse,
  GddTraitAxesResponse,
} from '../types/gddFiches'

export const GDD_FICHES_QUERY_KEY = ['gdd-fiches'] as const

export function gddFicheQueryKey(category: string, id: string) {
  return [...GDD_FICHES_QUERY_KEY, category, id] as const
}

export async function listGddFiches(): Promise<GddFichesListResponse> {
  const { data } = await apiClient.get<GddFichesListResponse>('/api/v1/gdd-fiches')
  return data
}

export async function getGddFiche(category: string, id: string): Promise<GddFicheDetail> {
  const { data } = await apiClient.get<GddFicheDetail>(
    `/api/v1/gdd-fiches/${encodeURIComponent(category)}/${encodeURIComponent(id)}`,
  )
  return data
}

/** Recherche plein texte des fiches (palette CTRL+K) ; `q` d'au moins 2 caractères. */
export async function searchGddFiches(
  q: string,
  limit: number,
  signal?: AbortSignal,
): Promise<GddFichesSearchResponse> {
  const { data } = await apiClient.get<GddFichesSearchResponse>('/api/v1/gdd-fiches/search', {
    params: { q, limit },
    signal,
  })
  return data
}

export function traitAxesQueryKey(entryId: string) {
  return [...GDD_FICHES_QUERY_KEY, 'trait-axes', entryId] as const
}

/** Axes de caractère d'un personnage (vue Jouer) ; liste vide si la base n'en a pas. */
export async function getTraitAxes(entryId: string): Promise<GddTraitAxesResponse> {
  const { data } = await apiClient.get<GddTraitAxesResponse>(
    `/api/v1/gdd-fiches/trait-axes/${encodeURIComponent(entryId)}`,
  )
  return data
}

/** Relit une fiche depuis Notion (seule écriture du GDD de l'écran). */
export async function syncGddEntity(name: string, categoryFile: string): Promise<GddSyncEntityResponse> {
  const { data } = await apiClient.post<GddSyncEntityResponse>(
    '/api/v1/gdd-notion-sync/sync-entity',
    { name, category_file: categoryFile },
    { timeout: API_TIMEOUTS.LLM_GENERATION },
  )
  return data
}

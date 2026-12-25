/**
 * Client API pour les flags in-game.
 */
import apiClient from './client'
import type {
  FlagsCatalogResponse,
} from '../types/flags'

/**
 * Liste les définitions de flags disponibles.
 */
export async function listFlags(params?: {
  q?: string
  category?: string
  favoritesOnly?: boolean
  semantic_type?: string
  scope?: string
}): Promise<FlagsCatalogResponse> {
  const response = await apiClient.get<FlagsCatalogResponse>(
    '/api/v1/mechanics/flags',
    { params }
  )
  return response.data
}

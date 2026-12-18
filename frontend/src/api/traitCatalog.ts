import apiClient from './client'
import type { TraitCatalog } from '../types/traitCatalog'

export async function getTraitCatalog(): Promise<TraitCatalog> {
  const response = await apiClient.get<TraitCatalog>('/api/v1/mechanics/systems/trait-catalog')
  return response.data
}

import { getTraitCatalog } from '../api/traitCatalog'
import type { TraitCatalog, TraitCatalogEntry } from '../types/traitCatalog'
import { createCatalogResource, type CatalogStatus } from './catalogResource'

export const traitCatalogResource = createCatalogResource<TraitCatalog>(getTraitCatalog)

export interface UseTraitCatalogResult {
  traits: TraitCatalogEntry[]
  status: CatalogStatus
  error: string | null
}

const NONE: TraitCatalogEntry[] = []

/** Catalogue des traits et de leurs alias de genre (story 20.19, cache module). */
export function useTraitCatalog(enabled = true): UseTraitCatalogResult {
  const { status, data, error } = traitCatalogResource.useCatalog(enabled)
  return { traits: data?.traits ?? NONE, status, error }
}

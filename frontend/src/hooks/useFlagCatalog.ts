import { listFlags } from '../api/flags'
import type { FlagDefinition } from '../types/flags'
import { createCatalogResource, type CatalogStatus } from './catalogResource'

export const flagCatalogResource = createCatalogResource<FlagDefinition[]>(async () => (await listFlags()).flags)

export interface UseFlagCatalogResult {
  flags: FlagDefinition[]
  status: CatalogStatus
  error: string | null
}

const NONE: FlagDefinition[] = []

/**
 * Catalogue des flags (`FlagCatalog.csv`), un seul `listFlags` pour l'app (story 20.19) : condition,
 * flag posé, puces. Un flag ajouté au catalogue depuis la fiche de scène n'apparaît qu'au rechargement.
 */
export function useFlagCatalog(enabled = true): UseFlagCatalogResult {
  const { status, data, error } = flagCatalogResource.useCatalog(enabled)
  return { flags: data ?? NONE, status, error }
}

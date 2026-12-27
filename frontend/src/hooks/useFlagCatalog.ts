import { listFlags } from '../api/flags'
import type { FlagDefinition } from '../types/flags'
import { createCatalogResource, type CatalogStatus } from './catalogResource'

export const flagCatalogResource = createCatalogResource<FlagDefinition[]>(async () => (await listFlags()).flags)

export interface UseFlagCatalogResult {
  flags: FlagDefinition[]
  status: CatalogStatus
}

const NONE: FlagDefinition[] = []

/**
 * Catalogue des flags (GDD et `FlagCatalog.csv`), un seul `listFlags` pour l'app (story 20.19) :
 * conditions, effets, flag posé, puces, vue Jouer. Un flag venu d'une synchro Notion apparaît au rechargement.
 */
export function useFlagCatalog(enabled = true): UseFlagCatalogResult {
  const { status, data } = flagCatalogResource.useCatalog(enabled)
  return { flags: data ?? NONE, status }
}

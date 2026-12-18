import { getSkillCheckCatalog } from '../api/skillCheckCatalog'
import type { SkillCheckCatalog, SkillCheckCatalogEntry } from '../types/skillCheckCatalog'
import { createCatalogResource, type CatalogStatus } from './catalogResource'

export const skillCheckCatalogResource = createCatalogResource<SkillCheckCatalog>(getSkillCheckCatalog)

export interface UseSkillCheckCatalogResult {
  attributes: SkillCheckCatalogEntry[]
  skills: SkillCheckCatalogEntry[]
  status: CatalogStatus
  isLoading: boolean
  error: string | null
}

const NONE: SkillCheckCatalogEntry[] = []

/** Charge le catalogue caractéristiques/compétences (cache module). */
export function useSkillCheckCatalog(enabled = true): UseSkillCheckCatalogResult {
  const { status, data, error } = skillCheckCatalogResource.useCatalog(enabled)
  return {
    attributes: data?.attributes ?? NONE,
    skills: data?.skills ?? NONE,
    status,
    isLoading: status === 'loading' || (enabled && status === 'idle'),
    error,
  }
}

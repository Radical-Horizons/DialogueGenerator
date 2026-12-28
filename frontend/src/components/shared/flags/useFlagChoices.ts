import { useMemo } from 'react'
import type { CatalogFieldMode } from '../../../hooks/useCatalogField'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useGraphStore } from '../../../store/graphStore'
import type { FlagDefinition } from '../../../types/flags'

/** Nature d'un flag : une condition ou un effet n'accepte que la sienne. */
export type FlagNature = 'bool' | 'compteur' | 'enum'

/** `null` quand le catalogue ne le dit pas : le flag est alors admis partout. */
export function natureOf(flag: FlagDefinition): FlagNature | null {
  const nature = flag.semanticType
  return nature === 'bool' || nature === 'compteur' || nature === 'enum' ? nature : null
}

const NATURE_LABELS: Record<FlagNature, string> = {
  bool: 'flag vrai ou faux',
  compteur: 'compteur',
  enum: 'flag à états',
}

export const flagNatureLabel = (nature: FlagNature): string => NATURE_LABELS[nature]

export const wrongNatureMessage = (flagId: string, actual: FlagNature, expected: FlagNature): string =>
  `« ${flagId} » est un ${NATURE_LABELS[actual]}, il faut ici un ${NATURE_LABELS[expected]}.`

export interface FlagChoices {
  mode: CatalogFieldMode
  catalogById: Record<string, FlagDefinition>
  /** Flags du catalogue et du dialogue, par nature. */
  idsByNature: Record<FlagNature, string[]>
}

/** Flags admis : catalogue et flags du dialogue ; catalogue injoignable ou vide : saisie libre. */
export function useFlagChoices(): FlagChoices {
  const { flags, status } = useFlagCatalog()
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  return useMemo(() => {
    const catalogById: Record<string, FlagDefinition> = {}
    const ids: Record<FlagNature, Set<string>> = { bool: new Set(), compteur: new Set(), enum: new Set() }
    for (const flag of flags) {
      catalogById[flag.id] = flag
      const nature = natureOf(flag)
      for (const list of nature ? [ids[nature]] : Object.values(ids)) list.add(flag.id)
    }
    for (const binding of bindings ?? []) ids[binding.type]?.add(binding.flagId)
    const mode: CatalogFieldMode =
      status === 'ready' ? (flags.length > 0 ? 'check' : 'free') : status === 'error' ? 'free' : 'wait'
    return {
      mode,
      catalogById,
      idsByNature: { bool: [...ids.bool], compteur: [...ids.compteur], enum: [...ids.enum] },
    }
  }, [flags, status, bindings])
}

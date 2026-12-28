/**
 * Réglages de contexte que le compte garde : leurs défauts, leurs bornes, et la reprise de la copie du
 * poste. La copie locale et celle du compte ont la même forme (`keptContextSettings`).
 */

export type ContextOrganization = 'default' | 'narrative' | 'minimal'
export type ContextOptimizationStrategy = 'conservative' | 'aggressive'

export interface KeptContextSettings {
  /** Champs cochés, par type de fiche. */
  fieldConfigs: Record<string, string[]>
  /** Types dont la sélection par défaut a déjà été appliquée, ou changée par l'auteur. */
  fieldDefaultsInitialized: Record<string, boolean>
  /** Types où l'auteur a décoché des champs : les seuls dont la sélection part. Ailleurs, fiche entière. */
  narrowedFields: Record<string, boolean>
  fieldDefaultsVersion: number
  organization: ContextOrganization
  /** FR21 — clés « type:nom » à ne pas réduire en premier (max 200 côté API). */
  contextOptimizationPinnedKeys: string[]
  contextOptimizationStrategy: ContextOptimizationStrategy
  /** Seuil d'avertissement avant génération (1–100). */
  contextOptimizationProxyThreshold: number
}

export const CONTEXT_ELEMENT_TYPES = ['character', 'location', 'item', 'species', 'community'] as const

const MAX_OPTIMIZATION_PINS = 200
/** À relever quand la sélection par défaut change : celle des postes repart alors de zéro. */
const FIELD_DEFAULTS_VERSION = 3

export function defaultContextSettings(): KeptContextSettings {
  return {
    fieldConfigs: Object.fromEntries(CONTEXT_ELEMENT_TYPES.map((elementType) => [elementType, []])),
    fieldDefaultsInitialized: {},
    narrowedFields: {},
    fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
    organization: 'narrative',
    contextOptimizationPinnedKeys: [],
    contextOptimizationStrategy: 'conservative',
    contextOptimizationProxyThreshold: 50,
  }
}

export function clampOptimizationPins(keys: string[]): string[] {
  return [...new Set(keys.map((key) => key.trim()).filter(Boolean))].slice(0, MAX_OPTIMIZATION_PINS)
}

export function clampProxyThreshold(percent: number): number {
  return Number.isFinite(percent) ? Math.min(100, Math.max(1, Math.round(percent))) : 50
}

export function keptContextSettings(state: KeptContextSettings): KeptContextSettings {
  return {
    fieldConfigs: state.fieldConfigs,
    fieldDefaultsInitialized: state.fieldDefaultsInitialized,
    narrowedFields: state.narrowedFields,
    fieldDefaultsVersion: state.fieldDefaultsVersion,
    organization: state.organization,
    contextOptimizationPinnedKeys: state.contextOptimizationPinnedKeys,
    contextOptimizationStrategy: state.contextOptimizationStrategy,
    contextOptimizationProxyThreshold: state.contextOptimizationProxyThreshold,
  }
}

/**
 * Avant la version 3, champs et organisation n'atteignaient aucune génération, qui prenait la fiche
 * entière en « narratif » : une copie plus ancienne garde ce rendu.
 */
function keptFields(persisted: Partial<KeptContextSettings>) {
  const defaults = defaultContextSettings()
  if (persisted.fieldDefaultsVersion !== FIELD_DEFAULTS_VERSION) {
    const { fieldConfigs, fieldDefaultsInitialized, narrowedFields } = defaults
    return {
      fieldConfigs,
      fieldDefaultsInitialized,
      narrowedFields,
      ...(persisted.organization === 'default' && { organization: defaults.organization }),
    }
  }
  const chosen = Object.entries(persisted.fieldConfigs ?? {}).filter(([, fields]) => fields.length > 0)
  return {
    fieldConfigs: { ...defaults.fieldConfigs, ...persisted.fieldConfigs },
    narrowedFields: persisted.narrowedFields ?? {},
    fieldDefaultsInitialized: {
      ...persisted.fieldDefaultsInitialized,
      ...Object.fromEntries(chosen.map(([elementType]) => [elementType, true])),
    },
  }
}

/** La copie du poste ou du compte posée sur l'état courant : une clé absente ou hors bornes garde la valeur courante. */
export function mergeContextSettings<State extends KeptContextSettings>(persistedState: unknown, current: State): State {
  const persisted = (persistedState ?? {}) as Partial<KeptContextSettings>
  const {
    contextOptimizationPinnedKeys: pins,
    contextOptimizationStrategy: strategy,
    contextOptimizationProxyThreshold: threshold,
  } = persisted
  return {
    ...current,
    ...persisted,
    ...keptFields(persisted),
    fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
    contextOptimizationPinnedKeys: pins ? clampOptimizationPins(pins) : current.contextOptimizationPinnedKeys,
    contextOptimizationStrategy:
      strategy === 'aggressive' || strategy === 'conservative' ? strategy : current.contextOptimizationStrategy,
    contextOptimizationProxyThreshold:
      threshold === undefined ? current.contextOptimizationProxyThreshold : clampProxyThreshold(threshold),
  }
}

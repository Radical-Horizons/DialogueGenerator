import type { ContextDroppingCaseKind } from '../../types/graph'

/** Profils de `rules_profile`, dits à l'auteur. */
export const PROFILE_LABEL: Record<string, string> = { strict: 'Strict', light: 'Léger' }

/** Cas signalés par « Fiches non utilisées ». */
export const CASE_KIND_LABEL: Record<ContextDroppingCaseKind, string> = {
  context_dropping: 'Non utilisée',
  too_subtle: 'Sans test ni réputation',
  mandatory_missing: 'Information obligatoire absente',
}

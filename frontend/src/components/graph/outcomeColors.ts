import { redesignState } from '../../theme/redesignTokens'
import type { TestOutcomeHandle } from '../../utils/graphEdgeBuilders'

/** Couleur du nom d'une issue (boards `Graphe` et `Paliers`) ; celle de son port est celle du lien. */
export const OUTCOME_TEXT_COLORS: Record<TestOutcomeHandle, string> = {
  'critical-failure': redesignState.error,
  failure: redesignState.error,
  success: redesignState.ok,
  'critical-success': redesignState.criticalSuccess,
}

/** Les mêmes, sur l'en-tête relevé d'une carte. */
export const HEADER_OUTCOME_COLORS: Record<TestOutcomeHandle, string> = {
  ...OUTCOME_TEXT_COLORS,
  success: redesignState.okOnHeader,
}

import { redesignState, redesignText } from '../../theme/redesignTokens'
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

/**
 * « À valider » sur l'en-tête relevé d'une carte : l'orange des autres écrans n'y tient que 4,3:1 en
 * Papier ; un dixième du texte fort le porte à 4,9:1 (`outcomeColors.test.ts`).
 */
export const PENDING_ON_HEADER_SHARE = 90
export const PENDING_ON_HEADER_COLOR = `color-mix(in srgb, ${redesignState.pending} ${PENDING_ON_HEADER_SHARE}%, ${redesignText.strong})`

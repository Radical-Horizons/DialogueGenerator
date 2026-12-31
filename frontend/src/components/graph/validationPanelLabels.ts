import type { ValidationErrorDetail } from '../../types/graph'

/**
 * Libellés par type d'erreur (FR36 structure + FR37 complétude + FR46 simulation).
 * Pas d'icône par type : le libellé dit déjà ce qui ne va pas, la gravité passe par le
 * point d'état (`ValidationSeverityDot`).
 */
export const LABEL_FOR_TYPE: Record<string, string> = {
  orphan_node: 'Répliques sans lien entrant',
  broken_reference: 'Références cassées',
  empty_node: 'Répliques sans contenu',
  missing_display_name: 'Répliques sans titre',
  missing_stable_id: 'Identifiants à réparer',
  missing_dialogue_text: 'Répliques vides',
  missing_test: 'Tests incomplets',
  unreachable_node: "Répliques jamais atteintes depuis l'ouverture",
  cycle_detected: 'Cycles détectés',
  lore_contradiction_explicit: 'Lore — contradictions explicites',
  lore_contradiction_potential: 'Lore — incohérences potentielles',
  lore_potential_ambiguity: 'Lore — ambiguïté référentielle',
  dead_end_node: 'Répliques jamais atteintes',
  cul_de_sac_node: 'Répliques sans suite',
  dialogue_flag_undeclared: 'Flags utilisés mais non déclarés dans la scène',
  dialogue_flag_unused: 'Flags déclarés mais non utilisés (avertissement)',
  dialogue_flag_not_in_unity: 'Flags inconnus du jeu, catalogue Unity à régénérer (avertissement)',
}

export function isDocumentIdRepairable(err: ValidationErrorDetail): boolean {
  return err.type === 'missing_stable_id' && Boolean(err.node_id)
}

export function getLabelForType(type: string): string {
  return LABEL_FOR_TYPE[type] ?? 'Autres'
}

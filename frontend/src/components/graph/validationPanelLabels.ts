import type { ValidationErrorDetail } from '../../types/graph'

/**
 * Libellés par type d'erreur (FR36 structure + FR37 complétude + FR46 simulation).
 * Pas d'icône par type : le libellé dit déjà ce qui ne va pas, la gravité passe par le
 * point d'état (`ValidationSeverityDot`).
 */
export const LABEL_FOR_TYPE: Record<string, string> = {
  orphan_node: 'Nœuds orphelins (sans connexion entrante)',
  broken_reference: 'Références cassées',
  empty_node: 'Nœuds vides',
  missing_display_name: 'Répliques sans titre',
  missing_stable_id: 'Identifiants à réparer',
  missing_dialogue_text: 'Répliques vides',
  missing_test: 'Tests incomplets',
  unreachable_node: "Nœuds inaccessibles depuis l'entrée",
  cycle_detected: 'Cycles détectés',
  lore_contradiction_explicit: 'Lore — contradictions explicites',
  lore_contradiction_potential: 'Lore — incohérences potentielles',
  lore_potential_ambiguity: 'Lore — ambiguïté référentielle',
  dead_end_node: 'Dead ends (nœuds inatteignables)',
  cul_de_sac_node: 'Cul-de-sacs (nœuds sans sortie non-END)',
  dialogue_flag_undeclared: 'Flags — référencé mais non déclaré pour ce dialogue',
  dialogue_flag_unused: 'Flags — déclaré mais non utilisé (avertissement)',
  dialogue_flag_not_in_unity: 'Flags — inconnu du jeu, catalogue Unity à régénérer (avertissement)',
}

export function isDocumentIdRepairable(err: ValidationErrorDetail): boolean {
  return err.type === 'missing_stable_id' && Boolean(err.node_id)
}

export function getLabelForType(type: string): string {
  return LABEL_FOR_TYPE[type] ?? 'Autres'
}

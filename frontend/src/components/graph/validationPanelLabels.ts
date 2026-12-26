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
  missing_display_name: 'DisplayName manquant',
  missing_stable_id: 'StableID / identifiant document',
  missing_dialogue_text: 'Contenu dialogue vide (FR37)',
  missing_test: "Test d'attribut manquant (FR37)",
  unreachable_node: "Nœuds inaccessibles depuis l'entrée",
  cycle_detected: 'Cycles détectés',
  lore_contradiction_explicit: 'Lore — contradictions explicites (FR38)',
  lore_contradiction_potential: 'Lore — incohérences potentielles (AC 4.3 #4)',
  lore_potential_ambiguity: 'Lore — ambiguïté référentielle (FR39)',
  dead_end_node: 'Dead ends (nœuds inatteignables)',
  cul_de_sac_node: 'Cul-de-sacs (nœuds sans sortie non-END)',
  dialogue_flag_undeclared: 'Flags — référencé mais non déclaré pour ce dialogue (FR93)',
  dialogue_flag_unused: 'Flags — déclaré mais non utilisé (avertissement)',
  dialogue_flag_not_in_unity: 'Flags — inconnu du jeu, catalogue Unity à régénérer (avertissement)',
}

export function isDocumentIdRepairable(err: ValidationErrorDetail): boolean {
  return (
    err.type === 'missing_stable_id' &&
    Boolean(err.node_id) &&
    (err.message.includes('data.id') || err.message.includes('identifiant document'))
  )
}

export function getLabelForType(type: string): string {
  return LABEL_FOR_TYPE[type] ?? 'Autres'
}

/**
 * Libellés et comptage batch pour les choix du graphe (aligné backend : un nœud par emplacement vide).
 */
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from './graphEdgeBuilders'

export function choiceHasNonemptyTest(choice: { test?: unknown }): boolean {
  const tv = choice.test
  return tv != null && (typeof tv !== 'string' || String(tv).trim() !== '')
}

export interface SlotChoice {
  targetNode?: string | null
  test?: unknown
  testCriticalFailureNode?: string | null
  testFailureNode?: string | null
  testSuccessNode?: string | null
  testCriticalSuccessNode?: string | null
  /** Fin voulue (story 20.8 lot B) : métadonnée d'éditeur, retirée à l'export. */
  intendedEnd?: boolean
}

/** Nom d'une issue de test (`critical-failure`…), tel que l'API le reçoit en `target_outcome`. */
export function isTestOutcomeName(value: unknown): value is TestOutcomeHandle {
  return TEST_RESULT_EDGE_CONFIG.some(({ handleId }) => handleId === value)
}

export const isOpenTarget = (target: string | null | undefined): boolean => !target || target === 'END'

/** Issues d'un choix testé restant à écrire. */
export function countOpenTestOutcomes(choice: SlotChoice): number {
  return TEST_RESULT_EDGE_CONFIG.filter(({ field }) => isOpenTarget(choice[field])).length
}

/** Puce d'une réponse qui termine la scène (board `Graphe`). */
export const INTENDED_END_LABEL = '■ FIN'

/**
 * L'auteur a dit que cette réponse termine la scène : sans test et sans suite écrite.
 * `END` posé par défaut, sans marque, reste « à écrire » (miroir de `is_intended_end`).
 */
export function isIntendedEnd(choice: SlotChoice): boolean {
  return choice.intendedEnd === true && !choiceHasNonemptyTest(choice) && isOpenTarget(choice.targetNode)
}

/** Nœuds qu'un lot écrit sous ce choix (miroir de `services/graph_choice_slots.py`). */
function countOpenSlots(choice: SlotChoice): number {
  if (!isOpenTarget(choice.targetNode)) return 0
  if (choiceHasNonemptyTest(choice)) return countOpenTestOutcomes(choice)
  return isIntendedEnd(choice) ? 0 : 1
}

export function choiceHasOpenSlot(choice: SlotChoice): boolean {
  return countOpenSlots(choice) > 0
}

/** Nombre de nœuds générés pour « tous les choix » : les emplacements encore vides. */
export function countExpandedBatchNodesForChoices(
  choices: SlotChoice[] | undefined | null
): number {
  return (choices ?? []).reduce((total, choice) => total + countOpenSlots(choice), 0)
}

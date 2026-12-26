import { randomHex } from './randomId'

/**
 * choiceId stable déterministe (miroir backend ``stable_choice_id`` / ADR-008).
 */
export function stableChoiceId(nodeId: string, choiceIndex: number): string {
  return `choice_${nodeId}_${choiceIndex}`
}

/** Clé d'une réponse dans le graphe : celle de son port (`choice:<clé>`) et de ses arêtes. */
export function choiceKeyOf(choice: unknown, index: number): string {
  return (choice as { choiceId?: string } | null | undefined)?.choiceId ?? `__idx_${index}`
}

/**
 * Id d'une réponse ajoutée dans la scène, jamais son rang : deux auteurs qui en ajoutent une à la
 * même réplique auraient le même, et la fusion d'un conflit (`sceneMerge`) n'en garderait qu'une.
 */
export function newChoiceId(nodeId: string): string {
  return `choice_${nodeId}_${randomHex(4)}`
}

/** Réponses au plus par réplique, schéma Unity v1.1.0 : 8, 4 en mode cutscene. */
export function maxChoicesOf(nodeData: unknown): number {
  return (nodeData as { cutsceneMode?: unknown } | null | undefined)?.cutsceneMode === true ? 4 : 8
}

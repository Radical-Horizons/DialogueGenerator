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

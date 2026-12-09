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
 * Premier `choice_<nodeId>_<i>` qu'aucune réponse du nœud ne porte ni ne recevra (ajout dans la
 * scène, 18.6) : une réponse sans id prend `stableChoiceId(nodeId, i)` à son index à
 * l'enregistrement, cet id lui est donc réservé.
 */
export function nextFreeChoiceId(nodeId: string, choices: readonly unknown[]): string {
  const used = new Set(
    choices.map((c, i) => {
      const id = (c as { choiceId?: unknown } | null | undefined)?.choiceId
      return typeof id === 'string' ? id : stableChoiceId(nodeId, i)
    })
  )
  let index = 0
  while (used.has(stableChoiceId(nodeId, index))) index += 1
  return stableChoiceId(nodeId, index)
}

/** Réponses au plus par réplique, schéma Unity v1.1.0 : 8, 4 en mode cutscene. */
export function maxChoicesOf(nodeData: unknown): number {
  return (nodeData as { cutsceneMode?: unknown } | null | undefined)?.cutsceneMode === true ? 4 : 8
}

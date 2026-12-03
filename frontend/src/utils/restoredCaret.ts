/**
 * Position du curseur après un undo / redo appliqué par le store (story 18.4) : à la fin de la
 * zone modifiée du texte restauré, comme l'undo natif, et non en fin de champ.
 */
export function caretAfterRestore(previous: string, restored: string): number {
  const max = Math.min(previous.length, restored.length)
  let prefix = 0
  while (prefix < max && previous[prefix] === restored[prefix]) prefix += 1
  let suffix = 0
  while (
    suffix < max - prefix &&
    previous[previous.length - 1 - suffix] === restored[restored.length - 1 - suffix]
  ) {
    suffix += 1
  }
  return restored.length - suffix
}

/** Pose le curseur sur un champ qui a le focus, après un remplacement de sa valeur par le store. */
export function placeCaretAfterRestore(
  field: HTMLInputElement | HTMLTextAreaElement,
  previous: string,
): void {
  const caret = caretAfterRestore(previous, field.value)
  field.setSelectionRange(caret, caret)
}

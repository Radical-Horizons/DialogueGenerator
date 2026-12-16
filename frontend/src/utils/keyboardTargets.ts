/**
 * Où vont les frappes (story 20.14) : une touche seule (L, J, K, G, R, D, P, 1–9, ?) ne part
 * jamais d'un champ de saisie. Une seule définition, partagée par le registre de raccourcis, la
 * scène, la vue Jouer et la revue en série.
 */

/** Champs `<input>` qui ne reçoivent pas de texte : une touche seule y garde son sens d'écran. */
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

/** Champ qui reçoit le texte tapé : `<textarea>`, `<input>` de texte, `<select>`, `contenteditable`. */
export function isTextEntryElement(element: EventTarget | Element | null | undefined): boolean {
  if (!element || typeof (element as Element).tagName !== 'string') return false
  const el = element as HTMLElement
  if (el.tagName === 'INPUT') return !NON_TEXT_INPUTS.has((el as HTMLInputElement).type)
  return el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable === true
}

/** Le focus du document est dans un champ de saisie. */
export function focusIsInTextEntry(): boolean {
  return typeof document !== 'undefined' && isTextEntryElement(document.activeElement)
}

/** La frappe part d'un champ de saisie (cible de l'événement ou focus du document). */
export function eventIsFromTextEntry(event: Pick<Event, 'target'>): boolean {
  return isTextEntryElement(event.target) || focusIsInTextEntry()
}

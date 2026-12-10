/**
 * Dernière modalité de saisie (story 18.9) : un champ de texte correspond toujours à
 * `:focus-visible`, même ouvert au clic. Son anneau de focus ne se pose que si le champ a été
 * ouvert au clavier (ENTRÉE, ESPACE, TAB de la chaîne, création au clavier), jamais au clic.
 */
let lastWasKeyboard = false
let installed = false

function install(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener(
    'keydown',
    (event) => {
      if (!event.ctrlKey && !event.altKey && !event.metaKey) lastWasKeyboard = true
    },
    true
  )
  const toPointer = () => {
    lastWasKeyboard = false
  }
  window.addEventListener('pointerdown', toPointer, true)
  window.addEventListener('mousedown', toPointer, true)
}

install()

/** La dernière interaction est-elle une touche (hors raccourci) plutôt qu'un pointeur ? */
export function lastInteractionWasKeyboard(): boolean {
  return lastWasKeyboard
}

/**
 * Dernière modalité de saisie (story 18.9) : un champ de texte correspond toujours à
 * `:focus-visible`, même ouvert au clic. Son anneau de focus ne se pose que si le champ a été
 * ouvert au clavier (ENTRÉE, ESPACE, TAB de la chaîne, création au clavier), jamais au clic.
 */
let lastWasKeyboard = false
/** Type du dernier `pointerdown` (`mouse`, `touch`, `pen`) ; vide avant le premier. */
let lastPointerType = ''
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
  window.addEventListener(
    'pointerdown',
    (event) => {
      lastPointerType = event.pointerType
      toPointer()
    },
    true
  )
  window.addEventListener('mousedown', toPointer, true)
}

install()

/** La dernière interaction est-elle une touche (hors raccourci) plutôt qu'un pointeur ? */
export function lastInteractionWasKeyboard(): boolean {
  return lastWasKeyboard
}

/**
 * La dernière interaction est-elle un doigt ou un stylet (story 20.18 lot B) ? Un champ ouvert
 * ainsi montre « Terminé » et se garde au-dessus du clavier logiciel. Le `mousedown` de
 * compatibilité qui suit un toucher ne change rien : seul `pointerdown` dit le type.
 */
export function lastInteractionWasTouch(): boolean {
  return !lastWasKeyboard && (lastPointerType === 'touch' || lastPointerType === 'pen')
}

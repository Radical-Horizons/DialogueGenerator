/**
 * Où va le focus quand une fenêtre se ferme (story 14.4) : au contrôle qui l'a ouverte ; s'il n'est plus
 * là (entrée de menu, élément supprimé), à la fenêtre restée ouverte dessous, sinon à la carte
 * sélectionnée du Graphe, sinon au titre de la page.
 */

/** Repli propre à l'écran affiché, avant le titre de la page. Rend `false` s'il n'a rien à proposer. */
type ScreenFallback = () => boolean

let screenFallback: ScreenFallback | null = null

export function registerFocusFallback(fallback: ScreenFallback): () => void {
  screenFallback = fallback
  return () => {
    if (screenFallback === fallback) screenFallback = null
  }
}

/** Le focus est dans une fenêtre : un raccourci qui agit derrière elle doit se taire. */
export const focusIsInModal = (): boolean => !!document.activeElement?.closest('[aria-modal="true"]')

/** Personne n'a pris le focus, ou seulement le repli ci-dessous : un déplacement en attente peut le prendre. */
export function isFocusFree(active: Element | null = document.activeElement): boolean {
  return !active || active === document.body || active.hasAttribute('data-focus-fallback')
}

function focused(element: HTMLElement | null | undefined): boolean {
  element?.focus({ preventScroll: true })
  return !!element && document.activeElement === element
}

function focusOpenWindow(): boolean {
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[aria-modal="true"]'))
  const panel = panels[panels.length - 1]
  if (!panel) return false
  const controls = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
  return focused(panel) || focused(panel.querySelector<HTMLElement>(controls))
}

/** Le titre se lit, il ne s'active pas : focalisable par le code seulement, sans contour (`index.css`). */
export function focusPageTitle(): boolean {
  const title = document.querySelector<HTMLElement>('h1') ?? document.querySelector<HTMLElement>('main')
  if (!title) return false
  if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1')
  title.setAttribute('data-focus-fallback', '')
  return focused(title)
}

/** Repli seul : l'appelant a déjà essayé son ouvreur, ou n'en a pas. */
export function focusFallback(): void {
  if (!isFocusFree()) return
  if (focusOpenWindow() || screenFallback?.()) return
  focusPageTitle()
}

/** À la fermeture, dans le nettoyage de l'effet : l'écran d'après n'est en place qu'à la microtâche. */
export function returnFocus(opener: HTMLElement | null | undefined): void {
  if (opener?.isConnected && opener !== document.body) opener.focus()
  queueMicrotask(focusFallback)
}

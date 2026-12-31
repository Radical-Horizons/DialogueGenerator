/**
 * Le contrôle qui a le focus peut disparaître, sa fenêtre ou son popover encore ouvert (« Interrompre »
 * à la fin du travail, « Réessayer » réussi) : le focus reste dedans au lieu de tomber sur la page, où
 * les raccourcis agiraient derrière.
 */
import { isFocusFree } from './returnFocus'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
}

/** `mayTake` : faux tant qu'une autre fenêtre, ouverte par-dessus, a la main. Rend le nettoyage. */
export function keepFocusInside(panel: HTMLElement, mayTake: () => boolean = () => true): () => void {
  const active = document.activeElement
  let last: HTMLElement | null = active instanceof HTMLElement && panel.contains(active) ? active : null
  const onFocusIn = (event: FocusEvent) => {
    last = event.target instanceof HTMLElement && panel.contains(event.target) ? event.target : null
  }
  const observer = new MutationObserver(() => {
    if (!last || last.isConnected) return
    last = null
    if (!mayTake() || !isFocusFree()) return
    panel.focus({ preventScroll: true })
    if (isFocusFree()) focusableIn(panel)[0]?.focus({ preventScroll: true })
  })
  observer.observe(panel, { childList: true, subtree: true })
  document.addEventListener('focusin', onFocusIn)
  return () => {
    observer.disconnect()
    document.removeEventListener('focusin', onFocusIn)
  }
}

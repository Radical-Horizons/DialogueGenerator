/**
 * Tiroir modal de l'enveloppe Scène (classeur sous 1024 px, Contexte) : focus posé à l'ouverture,
 * TAB piégé, ÉCHAP ferme sans atteindre le graphe, le reste de l'enveloppe `inert` tant qu'il
 * est ouvert, focus rendu au bouton d'ouverture à la fermeture.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
}

export interface ModalDrawerOptions {
  panelRef: RefObject<HTMLElement>
  onClose: () => void
  /** Bouton qui a ouvert le tiroir : il reprend le focus à la fermeture. */
  returnFocusRef: RefObject<HTMLElement>
  /** Reste de l'enveloppe, rendu `inert` pendant l'ouverture. */
  inertRootRef?: RefObject<HTMLElement>
  /**
   * Faux tant qu'une modale ouverte depuis le tiroir (règles, optimisation, prompt) a la main :
   * elle gère alors son propre ÉCHAP et son focus.
   */
  active?: boolean
}

export function useModalDrawer({
  panelRef,
  onClose,
  returnFocusRef,
  inertRootRef,
  active = true,
}: ModalDrawerOptions): void {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const activeRef = useRef(active)
  activeRef.current = active

  useLayoutEffect(() => {
    const panel = panelRef.current
    const inertRoot = inertRootRef?.current ?? null
    const wasInert = inertRoot?.hasAttribute('inert') ?? true
    if (inertRoot && !wasInert) inertRoot.setAttribute('inert', '')
    if (panel) (focusableIn(panel)[0] ?? panel).focus()
    const returnTo = returnFocusRef.current
    return () => {
      // L'enveloppe redevient active avant de rendre le focus : un élément `inert` le refuse.
      if (inertRoot && !wasInert) inertRoot.removeAttribute('inert')
      const current = document.activeElement
      if (!current || current === document.body || !current.isConnected || panel?.contains(current)) {
        returnTo?.focus()
      }
    }
  }, [panelRef, returnFocusRef, inertRootRef])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current
      if (!panel || !activeRef.current) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusableIn(panel)
      if (items.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const current = document.activeElement as HTMLElement | null
      const inside = current ? panel.contains(current) : false
      if (event.shiftKey && (!inside || current === first || current === panel)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (!inside || current === last)) {
        event.preventDefault()
        first.focus()
      }
    }
    // Capture : ÉCHAP ne doit pas atteindre le graphe sous le tiroir.
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [panelRef])
}

/**
 * Tiroir modal de l'enveloppe Scène (classeur sous 1024 px, Contexte) : focus posé à l'ouverture,
 * TAB piégé, ÉCHAP ferme sans atteindre le graphe, le reste de l'enveloppe `inert` tant qu'il
 * est ouvert, focus rendu au bouton d'ouverture à la fermeture. Les fenêtres passent par
 * `ModalFocusTrap` (`components/shared/`), qui s'appuie sur lui.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { isFocusFree, returnFocus } from '../utils/returnFocus'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
}

/** Fenêtres et tiroirs modaux ouverts, le dernier au-dessus : lui seul lit ÉCHAP et TAB. */
const openModals: symbol[] = []

export function pushModal(): { isTop: () => boolean; remove: () => void } {
  const id = Symbol('modal')
  openModals.push(id)
  return {
    isTop: () => openModals[openModals.length - 1] === id,
    remove: () => {
      const at = openModals.indexOf(id)
      if (at !== -1) openModals.splice(at, 1)
    },
  }
}

export interface ModalDrawerOptions {
  panelRef: RefObject<HTMLElement>
  /** Absent : ÉCHAP ne ferme pas (travail en cours), et n'atteint pas non plus ce qui est dessous. */
  onClose?: () => void
  /** Bouton qui a ouvert le tiroir : il reprend le focus à la fermeture. */
  returnFocusRef: RefObject<HTMLElement>
  /** Reste de l'enveloppe, rendu `inert` pendant l'ouverture. */
  inertRootRef?: RefObject<HTMLElement>
  /**
   * Faux tant qu'une modale ouverte depuis le tiroir (règles, optimisation, prompt) a la main :
   * elle gère alors son propre ÉCHAP et son focus.
   */
  active?: boolean
  /** `panel` : le focus va au panneau, pas à sa première commande (« Interrompre », « Pause »). */
  initialFocus?: 'first' | 'panel'
}

export function useModalDrawer({
  panelRef,
  onClose,
  returnFocusRef,
  inertRootRef,
  active = true,
  initialFocus = 'first',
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
    // Un champ `autoFocus` du panneau a déjà pris le focus : il le garde.
    if (panel && !panel.contains(document.activeElement)) {
      const target = initialFocus === 'first' ? (focusableIn(panel)[0] ?? panel) : panel
      target.focus()
    }
    const returnTo = returnFocusRef.current
    return () => {
      // L'enveloppe redevient active avant de rendre le focus : un élément `inert` le refuse.
      if (inertRoot && !wasInert) inertRoot.removeAttribute('inert')
      const current = document.activeElement
      if (!current || current === document.body || !current.isConnected || panel?.contains(current)) {
        returnFocus(returnTo)
      }
    }
  }, [panelRef, returnFocusRef, inertRootRef, initialFocus])

  useEffect(() => {
    const modal = pushModal()
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current
      if (!panel || !activeRef.current || !modal.isTop()) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCloseRef.current?.()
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
    // Le contrôle qui a le focus peut disparaître fenêtre ouverte (« Interrompre » à la fin du travail) :
    // le focus reste dans la fenêtre au lieu de tomber sur la page.
    let last: HTMLElement | null = null
    const onFocusIn = (event: FocusEvent) => {
      last = event.target instanceof HTMLElement && panelRef.current?.contains(event.target) ? event.target : null
    }
    if (document.activeElement instanceof HTMLElement && panelRef.current?.contains(document.activeElement)) last = document.activeElement
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected) return
      last = null
      const panel = panelRef.current
      if (!panel || !activeRef.current || !modal.isTop() || !isFocusFree()) return
      panel.focus({ preventScroll: true })
      if (isFocusFree()) focusableIn(panel)[0]?.focus({ preventScroll: true })
    })
    if (panelRef.current) observer.observe(panelRef.current, { childList: true, subtree: true })
    document.addEventListener('focusin', onFocusIn)
    // Capture : ÉCHAP ne doit pas atteindre le graphe sous le tiroir.
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      observer.disconnect()
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('keydown', onKeyDown, true)
      modal.remove()
    }
  }, [panelRef])
}

/**
 * Champ ouvert au doigt gardé au-dessus du clavier logiciel (story 20.18 lot B, R7-B3).
 *
 * Le clavier réduit `window.visualViewport` sans toucher au viewport de mise en page : rien ne
 * remonte le champ tout seul. À chaque changement du viewport visible (et à chaque frappe, le champ
 * grandit), on mesure ce qui dépasse sous son bas et on le remonte d'autant, sans plus — et jamais
 * au point de faire passer son haut (le curseur au début d'un long texte) au-dessus du haut visible :
 * - dans le Script, le conteneur qui défile avance du dépassement ;
 * - dans le canvas, la vue se décale du dépassement (`graphViewStore.panCanvasBy`), zoom inchangé.
 * Sans `visualViewport`, rien.
 */
import { useEffect, type RefObject } from 'react'
import { useGraphViewStore } from '../../store/graphViewStore'
import { computeVisualViewportBottomInsetPx } from '../../hooks/useVisualViewportBottomInsetPx'

/** Air laissé entre le bas du champ et le haut du clavier (échelle des espacements). */
export const KEYBOARD_CLEARANCE_PX = 9

/** Ce qui dépasse sous le viewport visible, marge comprise ; 0 si tout se voit. */
export function overflowBelowVisualViewport(element: Element): number {
  if (typeof window === 'undefined' || !window.visualViewport) return 0
  // Bas visible = hauteur de mise en page moins ce que couvre le clavier (story 17.4).
  const visibleBottom = window.innerHeight - computeVisualViewportBottomInsetPx()
  const bottom = element.getBoundingClientRect().bottom + KEYBOARD_CLEARANCE_PX
  return Math.max(0, Math.round(bottom - visibleBottom))
}

/** Remontée à appliquer : le dépassement, bornée pour que le haut reste sous le haut visible. */
export function keyboardShift(element: Element): number {
  const overflow = overflowBelowVisualViewport(element)
  const viewport = typeof window === 'undefined' ? undefined : window.visualViewport
  if (overflow <= 0 || !viewport) return 0
  const room = Math.round(element.getBoundingClientRect().top - (viewport.offsetTop + KEYBOARD_CLEARANCE_PX))
  return Math.max(0, Math.min(overflow, room))
}

function scrollableAncestor(element: Element): HTMLElement | null {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = window.getComputedStyle(node)
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node
  }
  return null
}

/** Remonte `element` au-dessus du clavier ; vrai s'il a fallu le déplacer. */
export function keepAboveKeyboard(element: Element): boolean {
  const overflow = keyboardShift(element)
  if (overflow <= 0) return false
  if (element.closest('.react-flow')) {
    return useGraphViewStore.getState().panCanvasBy(0, -overflow)
  }
  const scroller = scrollableAncestor(element)
  if (scroller) {
    scroller.scrollTop += overflow
    return true
  }
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  return true
}

/**
 * Tant que `active`, garde `targetRef` (le champ et son « Terminé ») au-dessus du clavier.
 * L'hôte ne l'active que pour un champ ouvert au doigt : au bureau, rien ne bouge.
 */
export function useKeepFieldAboveKeyboard(targetRef: RefObject<Element>, active: boolean): void {
  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      const target = targetRef.current
      if (target?.isConnected) keepAboveKeyboard(target)
    }
    let frame = 0
    // Une ligne de plus agrandit le champ, mais après le rendu de la frappe : mesuré à l'image.
    const onInput = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(update)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    document.addEventListener('input', onInput, true)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      document.removeEventListener('input', onInput, true)
    }
  }, [active, targetRef])
}

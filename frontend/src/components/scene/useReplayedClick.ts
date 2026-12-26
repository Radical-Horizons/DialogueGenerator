/**
 * Dans l'en-tête d'une carte, d3-drag avale le `click` dès un pixel de mouvement, bien avant le
 * seuil où React Flow commence un glisser (classe `dragging`) : sans glisser, le clic est rejoué,
 * pour le champ comme pour la sélection de la carte.
 */
import { useRef, type PointerEvent } from 'react'

export function useReplayedClick() {
  const pressedRef = useRef(false)
  const timerRef = useRef<number | undefined>(undefined)

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    const pressedHere = pressedRef.current
    pressedRef.current = false
    const element = event.currentTarget
    if (!pressedHere || event.button !== 0 || element.closest('.react-flow__node.dragging')) return
    const { clientX, clientY, shiftKey, ctrlKey, metaKey, altKey } = event
    const replay = () => {
      if (!element.isConnected) return
      element.dispatchEvent(
        new window.MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          shiftKey,
          ctrlKey,
          metaKey,
          altKey,
        })
      )
    }
    // Deux tours : d3 ne lève son blocage du `click` que par un minuteur posé au `mouseup`, après celui-ci.
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = window.setTimeout(replay, 0)
    }, 0)
  }

  return {
    onPointerDown: () => {
      pressedRef.current = true
    },
    onPointerUp,
    onPointerLeave: () => {
      pressedRef.current = false
    },
    /** Le `click` est arrivé : il ne se rejoue pas. */
    onClickReceived: () => window.clearTimeout(timerRef.current),
  }
}

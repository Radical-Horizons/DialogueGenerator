import { useEffect, type RefObject } from 'react'

/** ÉCHAP, ou un appui hors du conteneur, ferme ce qu'il porte de flottant. */
export function useDismissOutside(containerRef: RefObject<HTMLElement>, onDismiss: () => void) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss()
    }
    const handleDown = (event: MouseEvent) => {
      const target = event.target
      // Liste de « Relier à… » d'une fenêtre du canvas, rendue à part dans `body`.
      if (target instanceof Element && target.closest('[role="listbox"]')) return
      if (containerRef.current && !containerRef.current.contains(target as Node)) onDismiss()
    }
    window.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handleDown)
    document.addEventListener('pointerdown', handleDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handleDown)
      document.removeEventListener('pointerdown', handleDown)
    }
  }, [containerRef, onDismiss])
}

import { useRef } from 'react'

/** Élément qui a le focus au premier rendu : le bouton qui vient d'ouvrir la fenêtre. */
export function useOpenerRef() {
  const openerRef = useRef<HTMLElement | null>(null)
  if (openerRef.current === null && typeof document !== 'undefined') {
    openerRef.current = document.activeElement as HTMLElement | null
  }
  return openerRef
}

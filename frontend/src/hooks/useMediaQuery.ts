/**
 * Abonnement à une media query CSS.
 *
 * `useViewportMode` classe en mobile/tablet/desktop ; certaines bascules ont
 * besoin d'un seuil qui ne tombe pas sur ces frontières (écran 2d : la barre
 * basse vit entre 1024 et 1200px, à cheval sur « desktop »).
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  const mql = useMemo(
    () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null),
    [query],
  )
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!mql) return () => {}
      // `addEventListener` sur MediaQueryList : Safari < 14 n'a que `addListener`.
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', onChange)
        return () => mql.removeEventListener('change', onChange)
      }
      mql.addListener(onChange)
      return () => mql.removeListener(onChange)
    },
    [mql],
  )
  // Pas d'état recopié dans un effet : même sans changement, il coûtait un rendu de plus à la mise à jour suivante.
  return useSyncExternalStore(subscribe, () => mql?.matches ?? false, () => false)
}

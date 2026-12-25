import { useMediaQuery } from './useMediaQuery'

/** Écrans Réglages et Profils : `stacked` (< 1024 px) empile les colonnes, `compact` (< 768 px) resserre l'en-tête. */
export function useAppPageSize(): { stacked: boolean; compact: boolean } {
  const wide = useMediaQuery('(min-width: 1024px)')
  const compact = useMediaQuery('(max-width: 767px)')
  return { stacked: !wide, compact }
}

import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { SCENE_TABLET_QUERY } from '../../../hooks/useSceneBinderLayout'

/**
 * Réécrire une sélection (story 20.13) : jamais en lecture seule (invité, droit absent) ni au
 * téléphone (`compact`, < 768 px) : README § 5, le téléphone écrit sans CTRL+K (story 20.18 lot A).
 * Sans `matchMedia`, rien ne garantit une tablette : la réécriture reste fermée.
 */
export function useRewriteAvailable(readOnly: boolean): boolean {
  const tablet = useMediaQuery(SCENE_TABLET_QUERY)
  return !readOnly && tablet
}

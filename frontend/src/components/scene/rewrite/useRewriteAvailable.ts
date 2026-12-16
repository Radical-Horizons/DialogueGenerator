import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { SCENE_TABLET_QUERY } from '../shell/useSceneBinderLayout'

/**
 * Réécrire une sélection (story 20.13) : jamais en lecture seule (invité, droit absent) ni au
 * téléphone (`compact`, < 768 px), où le geste tactile n'arrive qu'en 20.18.
 */
export function useRewriteAvailable(readOnly: boolean): boolean {
  const tablet = useMediaQuery(SCENE_TABLET_QUERY)
  return !readOnly && tablet
}

/** Revue en série (20.12 lot C) par-dessus la vue ; elle suit les droits du tiroir Lot et se referme avec la scène. */
import { useCallback, useEffect } from 'react'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import type { SceneView } from '../../../utils/sceneRoute'

export function useSceneReview(sceneId: string | null, allowed: boolean, selectView: (view: SceneView) => void) {
  const open = useSceneLotStore((s) => s.reviewOpen)
  useEffect(() => {
    if (!allowed) useSceneLotStore.getState().closeReview()
  }, [allowed])
  useEffect(() => {
    useSceneLotStore.getState().closeReview()
  }, [sceneId])
  // Déjà refermée par une vue choisie entre-temps : cette vue reste.
  const closeReview = useCallback(() => {
    if (!useSceneLotStore.getState().reviewOpen) return
    selectView('script')
  }, [selectView])
  return { reviewShown: open && allowed, closeReview }
}

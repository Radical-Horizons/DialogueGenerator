/**
 * Adresse de la scène (`/scene?scene=<id>&vue=<vue>`) : elle fait foi. Ce qui ouvre, reprend ou quitte
 * une scène ne fait que la changer.
 */
import { useCallback, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useGraphViewStore } from '../../../store/graphViewStore'
import type { UnityDialogueMetadata } from '../../../types/api'
import { setPendingValidationFocus } from '../../../utils/pendingValidationFocus'
import type { SceneResume } from '../../../utils/sceneResume'
import { buildSceneHref, isSameScene, readSceneLocation, sceneIdFromFilename } from '../../../utils/sceneRoute'

export function useSceneAddress() {
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { sceneId, view, viewCorrected } = readSceneLocation(searchParams)

  // Sans vue, ou vue inconnue : vue Graphe, adresse corrigée sans entrée d'historique.
  useEffect(() => {
    if (!viewCorrected) return
    const next = new URLSearchParams(searchParams)
    next.set('vue', view)
    setSearchParams(next, { replace: true })
  }, [viewCorrected, view, searchParams, setSearchParams])

  // Enregistrement refusé avant de changer de scène : l'adresse revient à la scène affichée.
  const routeDialogueRevert = useGraphViewStore((s) => s.routeDialogueRevert)
  useEffect(() => {
    if (!routeDialogueRevert) return
    useGraphViewStore.getState().clearRouteDialogueRevert()
    const next = new URLSearchParams(searchParams)
    next.set('scene', sceneIdFromFilename(routeDialogueRevert))
    setSearchParams(next, { replace: true })
  }, [routeDialogueRevert, searchParams, setSearchParams])

  const leaveScene = useCallback(() => {
    const next = new URLSearchParams(searchParams)
    next.delete('scene')
    setSearchParams(next, { replace: true })
  }, [searchParams, setSearchParams])

  /** Depuis le classeur : la vue en cours est gardée. */
  const changeScene = useCallback(
    (scene: UnityDialogueMetadata) => {
      if (isSameScene(scene.filename, sceneId)) return
      const next = new URLSearchParams(searchParams)
      next.set('scene', sceneIdFromFilename(scene.filename))
      next.set('vue', view)
      setSearchParams(next)
    },
    [searchParams, setSearchParams, view, sceneId],
  )
  /** Depuis l'Accueil : vue Graphe, quelle que soit la vue de l'adresse. */
  const openSceneFromHome = useCallback(
    (scene: Pick<UnityDialogueMetadata, 'filename'>) => navigate(buildSceneHref(scene.filename)),
    [navigate],
  )
  /** Depuis le rapport de validation : vue Graphe ; `useDialogueLoader` y sélectionne le nœud. */
  const openValidatedScene = useCallback(
    (documentId: string, focusNodeId?: string) => {
      setPendingValidationFocus(focusNodeId)
      navigate(buildSceneHref(documentId))
    },
    [navigate],
  )
  /** « REPRENDRE » : la scène dans la vue où elle a été laissée ; le Script y relit son chemin gardé. */
  const resumeScene = useCallback(
    (resume: SceneResume) => navigate(buildSceneHref(resume.sceneId, resume.view)),
    [navigate],
  )

  return { sceneId, view, leaveScene, changeScene, openSceneFromHome, openValidatedScene, resumeScene }
}

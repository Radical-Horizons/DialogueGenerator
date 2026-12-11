/**
 * Hors scène (section Graphe de `/`), P, « Jouer » et « Preview scénario » mènent à la vue Jouer
 * de la scène (story 20.24, lot C) : la demande de `graphViewStore.requestPlayView` y devient une
 * navigation. Monté seulement dans un routeur.
 */
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useGraphViewStore } from '../../store/graphViewStore'
import { buildSceneHref } from '../scene/shell/sceneRoute'

export function ScenePlayRedirect({ filename }: { filename: string | null }) {
  const navigate = useNavigate()
  const requests = useGraphViewStore((s) => s.playViewRequests)
  const served = useRef(requests)
  useEffect(() => {
    if (requests === served.current) return
    served.current = requests
    if (filename) navigate(buildSceneHref(filename, 'jouer'))
  }, [requests, filename, navigate])
  return null
}

/**
 * Garde la reprise de l'Accueil (story 20.26 lot A) tant qu'une scène est ouverte : à chaque
 * changement du chemin, de la fin de lecture ou de la vue, puis au départ (changement de scène,
 * démontage, `pagehide`). Composant sans rendu, pour que le calcul ne fasse jamais redessiner
 * l'enveloppe ; il n'écrit que quand le libellé change.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useScriptPath } from '../../../store/scriptPathStore'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { sceneResumePosition, writeSceneResume } from '../../../utils/sceneResume'
import { sceneIdFromFilename, type SceneView } from '../../../utils/sceneRoute'

export interface SceneResumeRecorderProps {
  sceneId: string
  view: SceneView
}

export function SceneResumeRecorder({ sceneId, view }: SceneResumeRecorderProps) {
  const steps = useScriptPath(sceneId)
  // Le store peut déjà tenir la scène suivante avant que l'enveloppe ne démonte ce composant.
  const holdsScene = useGraphStore(
    (s) => Boolean(s.documentId) && normalizeDialogueFilenameKey(s.documentId ?? '') === normalizeDialogueFilenameKey(sceneId),
  )
  // La référence des nœuds seule : la lecture ne se recalcule que quand le document change.
  const nodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  // Des nœuds pas encore lus écriraient « ouverture » par-dessus la vraie position.
  const position = useMemo(
    () => (holdsScene && Array.isArray(nodes) ? sceneResumePosition(nodes, steps) : null),
    [holdsScene, nodes, steps],
  )

  // Mis à jour dans l'effet, jamais au rendu : un rendu abandonné ne laisse rien au départ.
  const latest = useRef<{ sceneId: string; view: SceneView; position: string } | null>(null)

  useEffect(() => {
    if (position === null) return
    latest.current = { sceneId, view, position }
    writeSceneResume({ sceneId: sceneIdFromFilename(sceneId), view, position, at: new Date().toISOString() })
  }, [sceneId, view, position])

  useEffect(() => {
    const leave = () => {
      const current = latest.current
      if (!current) return
      writeSceneResume({
        sceneId: sceneIdFromFilename(current.sceneId),
        view: current.view,
        position: current.position,
        at: new Date().toISOString(),
      })
    }
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [])

  return null
}

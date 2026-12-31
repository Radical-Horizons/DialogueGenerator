/**
 * Garde la reprise de l'Accueil (story 20.26 lot A) tant qu'une scène est ouverte : à chaque
 * changement du chemin, de la fin de lecture ou de la vue, puis au départ (changement de scène,
 * démontage, `pagehide`). Composant sans rendu, abonné hors rendu : une frappe ne le redessine pas,
 * et il n'écrit que quand le libellé change. Il garde aussi la dernière réplique travaillée (carte
 * sélectionnée ou chemin changé), où le Graphe se rouvre.
 */
import { useEffect, useRef } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { scriptPathReader, useScriptPathStore } from '../../../store/scriptPathStore'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { writeLastReply } from '../../../utils/lastReply'
import { sceneResumePosition, writeSceneResume } from '../../../utils/sceneResume'
import { resolveScriptPath } from '../../../utils/scriptPath'
import { sceneIdFromFilename, type SceneView } from '../../../utils/sceneRoute'

export interface SceneResumeRecorderProps {
  sceneId: string
  view: SceneView
}

export function SceneResumeRecorder({ sceneId, view }: SceneResumeRecorderProps) {
  const latest = useRef<{ sceneId: string; view: SceneView; position: string } | null>(null)

  useEffect(() => {
    const readPath = scriptPathReader(sceneId)
    let read: { nodes: unknown; steps: unknown } | null = null
    let selected: string | null = null
    const record = () => {
      const { documentId, document, selectedNodeId } = useGraphStore.getState()
      // Le store peut déjà tenir la scène suivante avant que l'enveloppe ne démonte ce composant.
      if (!documentId || normalizeDialogueFilenameKey(documentId) !== normalizeDialogueFilenameKey(sceneId)) return
      const nodes = (document as { nodes?: unknown } | null)?.nodes
      // Des nœuds pas encore lus écriraient « ouverture » par-dessus la vraie position.
      if (!Array.isArray(nodes)) return
      const steps = readPath()
      if (selectedNodeId !== selected) {
        selected = selectedNodeId
        if (selected) writeLastReply(sceneId, selected)
      }
      if (read && read.steps !== steps) {
        const lastRead = resolveScriptPath(nodes, steps).blocks.at(-1)
        if (lastRead) writeLastReply(sceneId, lastRead.node.id)
      }
      if (read && read.nodes === nodes && read.steps === steps) return
      read = { nodes, steps }
      const position = sceneResumePosition(nodes, steps)
      const last = latest.current
      if (last && last.sceneId === sceneId && last.view === view && last.position === position) return
      latest.current = { sceneId, view, position }
      writeSceneResume({ sceneId: sceneIdFromFilename(sceneId), view, position, at: new Date().toISOString() })
    }
    record()
    const stops = [useGraphStore.subscribe(record), useScriptPathStore.subscribe(record)]
    return () => stops.forEach((stop) => stop())
  }, [sceneId, view])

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

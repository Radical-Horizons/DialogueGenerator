import { resolveScriptPath, type ScriptStep } from '../../utils/scriptPath'
import type { SceneView } from '../../utils/sceneRoute'
import { useGraphStore } from '../graphStore'
import { useGraphViewStore } from '../graphViewStore'
import { readScriptPath, useScriptPathStore } from '../scriptPathStore'

/**
 * Amène une réplique en vue. En Script, son bloc défile s'il est sur le chemin lu ; sinon le Script
 * passe par `steps`. Ailleurs, ou sans `steps` hors du chemin lu, le graphe s'ouvre sur sa carte.
 * Rend `true` quand elle est dans le Script.
 */
export function revealSceneNode(
  nodeId: string,
  steps: ScriptStep[] | null | undefined,
  view: SceneView | undefined,
): boolean {
  const graph = useGraphStore.getState()
  const scene = graph.dialogueMetadata?.filename || graph.documentId || null
  if (view === 'script' && scene) {
    const paths = useScriptPathStore.getState()
    const nodes = (graph.document as { nodes?: unknown } | null)?.nodes
    const reading = resolveScriptPath(nodes, readScriptPath(scene))
    const read = reading.blocks.some((block) => block.node.id === nodeId)
    if (!read && steps) paths.setPath(scene, steps)
    if (read || steps) {
      paths.requestScrollTo(scene, nodeId)
      return true
    }
  }
  graph.jumpToNode(nodeId)
  useGraphViewStore.getState().requestRevealGraph()
  return false
}

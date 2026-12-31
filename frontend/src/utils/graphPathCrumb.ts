import { scriptPlacePath } from './sceneDiagnostics'
import { openingNode, readNodes, resolveScriptPath, shortestScriptPaths, type ScriptStep } from './scriptPath'

/** « START › 01 › É. CRIT » jusqu'à la réplique ; `nodeId` nul : tout le chemin lu ; `null` : jamais atteinte. */
export function graphPathCrumb(rawNodes: unknown, read: readonly ScriptStep[], nodeId: string | null): string | null {
  const { blocks, crumbs } = resolveScriptPath(rawNodes, read)
  if (!nodeId) return crumbs.join(' › ') || null
  const place = blocks.findIndex((block) => block.node.id === nodeId)
  const steps =
    place >= 0
      ? blocks.slice(0, place).flatMap((block) => block.step ?? [])
      : shortestScriptPaths(rawNodes).get(nodeId)
  const opening = openingNode(readNodes(rawNodes))
  if (!steps || !opening) return null
  return steps.length > 0 ? `${opening.id} › ${scriptPlacePath(steps, null)}` : opening.id
}

/** Réplique d'une erreur d'export dans la scène ouverte : son titre, et « aller à » depuis toute vue. */
import type { SchemaValidationIssue } from '../../types/graph'
import { readNodes, scriptNodeTitle, shortestScriptPaths } from '../../utils/scriptPath'
import type { SceneView } from '../../utils/sceneRoute'
import { useGraphStore } from '../graphStore'
import { revealSceneNode } from './revealSceneNode'

const sceneNodes = () => readNodes((useGraphStore.getState().document as { nodes?: unknown } | null)?.nodes)

export function exportIssueWhere({ node_id }: SchemaValidationIssue): string | null {
  const node = node_id ? sceneNodes().find(({ id }) => id === node_id) : undefined
  return node ? scriptNodeTitle(node) : null
}

export function revealExportIssue({ node_id }: SchemaValidationIssue, view: SceneView | undefined): void {
  if (node_id) revealSceneNode(node_id, shortestScriptPaths(sceneNodes()).get(node_id), view)
}

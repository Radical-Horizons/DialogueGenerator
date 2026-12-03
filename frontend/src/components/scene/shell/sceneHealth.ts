/**
 * Santé de la scène pour la barre d'état (board `Problemes`) : mêmes comptes que
 * `GraphHealthBadge` — erreurs du graphe, avertissements visibles (cycles intentionnels exclus).
 */
import type { Edge, Node } from 'reactflow'
import type { ValidationErrorDetail } from '../../../types/graph'
import {
  formatGraphWarningBadgeLabel,
  summarizeGraphValidationWarnings,
} from '../../../utils/graphValidationSummary'

export type SceneHealthTone = 'error' | 'pending' | 'ok'

export interface SceneHealthProblem {
  message: string
  nodeId: string | null
  /** La réplique existe encore dans le graphe : « aller à » a un sens. */
  canGoTo: boolean
  /** Réplique concernée, lisible (extrait de la réplique). */
  where: string
  /** Locuteur de la réplique, en mono. */
  speaker: string
}

export interface SceneHealthSummary {
  tone: SceneHealthTone
  label: string
  errors: SceneHealthProblem[]
  warnings: SceneHealthProblem[]
}

const WHERE_MAX_CHARS = 48

function plural(n: number, word: string): string {
  return `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 'S' : ''}`
}

function describeProblem(problem: ValidationErrorDetail, nodesById: Map<string, Node>): SceneHealthProblem {
  // Un cycle n'a pas de `node_id` : il désigne ses répliques par `cycle_nodes`.
  const nodeId =
    problem.node_id ??
    (Array.isArray(problem.cycle_nodes) && typeof problem.cycle_nodes[0] === 'string'
      ? problem.cycle_nodes[0]
      : null)
  const node = nodeId ? nodesById.get(nodeId) : undefined
  const data = (node?.data ?? {}) as { line?: unknown; speaker?: unknown }
  const line = typeof data.line === 'string' ? data.line.replace(/\s+/g, ' ').trim() : ''
  const speaker = typeof data.speaker === 'string' ? data.speaker.trim() : ''
  const where = !nodeId
    ? 'Scène'
    : !node
      ? nodeId
      : line
        ? line.length > WHERE_MAX_CHARS
          ? `${line.slice(0, WHERE_MAX_CHARS).trimEnd()}…`
          : line
        : 'Réplique sans texte'
  return {
    message: problem.message,
    nodeId,
    canGoTo: Boolean(node),
    where,
    speaker: speaker.toUpperCase(),
  }
}

export function summarizeSceneHealth(
  nodes: Node[],
  edges: Edge[],
  validationErrors: ValidationErrorDetail[] | null | undefined,
  intentionalCycles: string[],
): SceneHealthSummary {
  const all = validationErrors ?? []
  const errors = all.filter((e) => e.severity === 'error')
  const warningSummary = summarizeGraphValidationWarnings(nodes, edges, all, intentionalCycles)
  const warnings = warningSummary.visibleWarnings
  // Libellé de l'en-tête du graphe (dont « N branches déconnectées ») ; s'il ne compte rien
  // d'« à traiter », le nombre d'avertissements visibles.
  const warningLabel =
    warningSummary.actionableWarningCount > 0
      ? formatGraphWarningBadgeLabel(warningSummary).toUpperCase()
      : plural(warnings.length, 'AVERTISSEMENT')
  const nodesById = new Map(nodes.map((n) => [n.id, n]))

  const tone: SceneHealthTone = errors.length > 0 ? 'error' : warnings.length > 0 ? 'pending' : 'ok'
  const label =
    tone === 'error'
      ? plural(errors.length, 'ERREUR')
      : tone === 'pending'
        ? warningLabel
        : 'AUCUN PROBLÈME'

  return {
    tone,
    label,
    errors: errors.map((e) => describeProblem(e, nodesById)),
    warnings: warnings.map((w) => describeProblem(w, nodesById)),
  }
}

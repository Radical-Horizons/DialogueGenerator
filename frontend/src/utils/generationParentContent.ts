/** Réplique parente telle qu'une génération l'envoie : ce qui ne mène nulle part n'y est pas. */
import type { Node } from 'reactflow'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { withoutAbsentOutcomes } from './textCardGraph'

/**
 * Normalise le contenu parent envoyé à l'API : retire "test" des choix quand il est vide,
 * pour éviter la branche "4 nœuds" côté backend après suppression du TestNode.
 */
function normalizeParentContentForGeneration(content: Record<string, unknown>): Record<string, unknown> {
  const choices = content.choices as Array<Record<string, unknown>> | undefined
  if (!Array.isArray(choices)) return content
  const normalizedChoices = choices.map((c) => {
    if (typeof c?.test !== 'string' || c.test.trim()) return c
    const { test: _unused, ...rest } = c
    void _unused
    return rest
  })
  return { ...content, choices: normalizedChoices }
}

/**
 * Contenu du parent tel que l'envoie une génération du graphe : issues vers des cartes absentes
 * retirées, test vide retiré. Synchrone : l'estimation de l'emplacement à écrire (story 20.11
 * lot B) envoie le même.
 */
export function generateNodeParentContent(
  state: { nodes: Node[] },
  parentNode: Node,
): Record<string, unknown> {
  const shown = withoutAbsentOutcomes(parentNode, new Set(state.nodes.map((n) => n.id)))
  return normalizeParentContentForGeneration(shown.data)
}

/** Contenu du parent où chaque lien vers `nodeId` (réponse, issue, suite) est rouvert. */
export function reopenTarget(content: Record<string, unknown>, nodeId: string): Record<string, unknown> {
  const reopened: Record<string, unknown> = { ...content }
  if (reopened.nextNode === nodeId) delete reopened.nextNode
  if (Array.isArray(content.choices)) {
    reopened.choices = content.choices.map((raw) => {
      if (!raw || typeof raw !== 'object') return raw
      const choice = { ...(raw as Record<string, unknown>) }
      if (choice.targetNode === nodeId) choice.targetNode = 'END'
      for (const { field } of TEST_RESULT_EDGE_CONFIG) {
        if (choice[field] === nodeId) delete choice[field]
      }
      return choice
    })
  }
  return reopened
}

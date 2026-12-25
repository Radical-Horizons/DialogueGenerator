/**
 * Champs de connexion d'un nœud (`nextNode`, issues d'un test) : qui l'emporte quand deux sources les
 * portent.
 */
import type { Edge } from 'reactflow'
import type { Choice } from '../types/dialogueNode'

/** La cible déjà posée l'emporte : une valeur vide ou absente ne détache jamais une issue écrite. */
export function pickTestConnectionField(current: unknown, incoming: unknown): string {
  if (typeof current === 'string' && current.trim() !== '') return current
  if (typeof incoming === 'string') return incoming
  return ''
}

/**
 * Pour une réplique sans réponse, aligne `nextNode` sur les arêtes du graphe : une mise à jour partie
 * d'une copie en retard ne défait pas un lien posé entre-temps.
 */
export function applyLinearNextNodeFromGraphEdges(
  dialogueNodeId: string,
  merged: Record<string, unknown>,
  edges: Edge[]
): Record<string, unknown> {
  const choices = (merged.choices as Choice[] | undefined) ?? []
  if (choices.length > 0) return merged
  let nextFromNextNodeType: string | undefined
  let nextFromSuivant: string | undefined
  for (const e of edges) {
    if (e.source !== dialogueNodeId) continue
    if (e.label === 'Suivant') {
      nextFromSuivant = e.target
    }
    if ((e.data as { edgeType?: string } | undefined)?.edgeType === 'nextNode') {
      nextFromNextNodeType = e.target
    }
  }
  const resolved = nextFromNextNodeType ?? nextFromSuivant
  if (!resolved) return merged
  return { ...merged, nextNode: resolved }
}

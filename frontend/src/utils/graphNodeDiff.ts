import type { Edge, Node } from 'reactflow'

/**
 * Forme comparable d'une valeur : ordre des clés ignoré ; absent, null, '', NaN, [], {} et
 * `{ items: [] }` équivalents — ce sont les défauts qu'un éditeur de mécanique ajoute à des données brutes.
 */
function canonicalValue(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return ''
  if (typeof value === 'number' && Number.isNaN(value)) return ''
  if (Array.isArray(value)) return value.length === 0 ? '' : value.map(canonicalValue)
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => [k, canonicalValue(v)] as const)
      .filter(([, v]) => v !== '')
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return entries.length === 0 ? '' : Object.fromEntries(entries)
  }
  return value
}

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(canonicalValue(a)) === JSON.stringify(canonicalValue(b))
}

/** Champs que `updates` modifie réellement sur `node` (`data.<champ>` pour les données). */
export function changedFieldKeys(node: Node, updates: Partial<Node>): string[] {
  const changed: string[] = []
  for (const [key, value] of Object.entries(updates)) {
    if (key === 'data' && value !== null && typeof value === 'object') {
      const before = (node.data ?? {}) as Record<string, unknown>
      for (const [field, next] of Object.entries(value as Record<string, unknown>)) {
        if (!sameValue(before[field], next)) changed.push(`data.${field}`)
      }
    } else if (!sameValue((node as unknown as Record<string, unknown>)[key], value)) {
      changed.push(key)
    }
  }
  return changed.sort()
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/**
 * Ce qu'un undo restaurerait : sert à reconnaître une écriture qui ne change rien d'effectif.
 * L'ordre des tableaux est ignoré : la reprojection du document range les TestNodes à part.
 */
export function graphContentKey(nodes: Node[], edges: Edge[], document: unknown): string {
  return JSON.stringify(
    canonicalValue({
      nodes: nodes.map((n) => ({ id: n.id, type: n.type, data: n.data })).sort(byId),
      edges: edges
        .map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle,
          targetHandle: e.targetHandle,
        }))
        .sort(byId),
      document,
    })
  )
}

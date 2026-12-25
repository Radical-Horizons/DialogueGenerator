/**
 * Disposition automatique d'un graphe par dagre, renvois mis à part.
 */
import dagre from 'dagre'
import type { Node, Edge } from 'reactflow'

export interface DagreLayoutOptions {
  direction: 'TB' | 'LR'
  nodeSpacing: { x: number; y: number }
  /** Taille de chaque nœud, jamais lue dans le DOM. */
  nodeSize: (node: Node) => { width: number; height: number }
}

/** En deçà, la cible d'un renvoi est une sortie partagée : elle reste sous ses sources. */
const RETURN_TARGET_MIN_DESCENDANTS = 3

/**
 * Rang de chaque nœud par le chemin le plus court depuis une entrée. `openingId` passe avant les
 * autres : sans lui, une carte détachée qui mène dans la suite en fausserait les rangs.
 */
export function breadthFirstDepths(
  nodes: ReadonlyArray<Pick<Node, 'id'>>,
  edges: Edge[],
  openingId?: string
): Map<string, number> {
  const successors = new Map<string, string[]>()
  const incoming = new Set<string>()
  for (const edge of edges) {
    const list = successors.get(edge.source) ?? []
    list.push(edge.target)
    successors.set(edge.source, list)
    incoming.add(edge.target)
  }
  const depths = new Map<string, number>()
  const visit = (rootId: string) => {
    if (depths.has(rootId)) return
    depths.set(rootId, 0)
    const queue = [rootId]
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head]
      const depth = depths.get(current) ?? 0
      for (const next of successors.get(current) ?? []) {
        if (depths.has(next)) continue
        depths.set(next, depth + 1)
        queue.push(next)
      }
    }
  }
  if (openingId !== undefined) visit(openingId)
  nodes.filter((node) => !incoming.has(node.id)).forEach((node) => visit(node.id))
  // Composantes sans racine (tout en boucle) : on part du premier nœud écrit.
  nodes.forEach((node) => visit(node.id))
  return depths
}

function countDescendants(nodeId: string, successors: Map<string, string[]>): number {
  const seen = new Set<string>([nodeId])
  const stack = [nodeId]
  while (stack.length > 0) {
    const current = stack.pop() as string
    for (const next of successors.get(current) ?? []) {
      if (seen.has(next)) continue
      seen.add(next)
      stack.push(next)
    }
  }
  return seen.size - 1
}

/**
 * Renvois vers un nœud déjà atteint plus haut (« retour au dialogue principal », boucle) :
 * classés comme liens descendants, ils tireraient leur cible — et toute la suite qui en
 * part — sous la branche qui y revient. Ils sont tracés mais ne comptent pas dans les rangs.
 */
export function findReturnEdges(nodes: Node[], edges: Edge[]): Set<string> {
  const depths = breadthFirstDepths(nodes, edges)
  const successors = new Map<string, string[]>()
  for (const edge of edges) {
    const list = successors.get(edge.source) ?? []
    list.push(edge.target)
    successors.set(edge.source, list)
  }
  const descendantCounts = new Map<string, number>()
  const returnEdgeIds = new Set<string>()
  for (const edge of edges) {
    const sourceDepth = depths.get(edge.source)
    const targetDepth = depths.get(edge.target)
    if (sourceDepth == null || targetDepth == null || targetDepth >= sourceDepth) continue
    if (!descendantCounts.has(edge.target)) {
      descendantCounts.set(edge.target, countDescendants(edge.target, successors))
    }
    if ((descendantCounts.get(edge.target) ?? 0) >= RETURN_TARGET_MIN_DESCENDANTS) {
      returnEdgeIds.add(edge.id)
    }
  }
  return returnEdgeIds
}

/**
 * Mêmes nœuds, positionnés par dagre. Dagre est conçu pour les DAG : devant un cycle, il applique
 * un ordre interne et rend quand même une disposition lisible (AC3).
 */
export function calculateDagreLayout(
  nodes: Node[],
  edges: Edge[],
  { direction, nodeSpacing, nodeSize }: DagreLayoutOptions
): Node[] {
  const dagreGraph = new dagre.graphlib.Graph()
  dagreGraph.setDefaultEdgeLabel(() => ({}))
  dagreGraph.setGraph({
    rankdir: direction,
    nodesep: nodeSpacing.x,
    ranksep: nodeSpacing.y,
    edgesep: Math.max(40, Math.round(nodeSpacing.x / 2)),
    // Sans `align`, dagre équilibre ses quatre alignements et centre chaque parent sur ses
    // enfants ; avec 'UL', le parent reste collé au premier enfant et la rangée part à droite.
    ranker: 'network-simplex',
  })

  nodes.forEach((node) => dagreGraph.setNode(node.id, nodeSize(node)))

  // Une cible absente du canvas (`END`) deviendrait un nœud fantôme au dernier rang,
  // qui entraînerait ses sources tout en bas du graphe.
  const nodeIds = new Set(nodes.map((node) => node.id))
  const layoutEdges = edges.filter(
    (edge) => edge.source !== edge.target && nodeIds.has(edge.source) && nodeIds.has(edge.target)
  )
  const returnEdgeIds = findReturnEdges(nodes, layoutEdges)
  layoutEdges.forEach((edge) => {
    if (returnEdgeIds.has(edge.id)) return
    dagreGraph.setEdge(edge.source, edge.target)
  })

  dagre.layout(dagreGraph)

  return nodes.map((node) => {
    const { x, y, width, height } = dagreGraph.node(node.id)
    // Dagre place le centre, React Flow le coin supérieur gauche.
    return { ...node, position: { x: x - width / 2, y: y - height / 2 } }
  })
}

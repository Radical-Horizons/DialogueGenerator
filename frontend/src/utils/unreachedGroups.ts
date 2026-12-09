/**
 * Répliques jamais atteintes (story 20.7, lot B ; board `Paliers`, palier « situer ») : celles
 * qu'aucun chemin ne relie à l'ouverture, regroupées par paquets reliés entre eux. Tout se lit
 * dans `document.nodes` ; le cadre ne se mesure que sur les positions déjà posées du canvas.
 */
import type { Node } from 'reactflow'
import { isOpenTarget } from './graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { readNodes, shortestScriptPaths, type ScriptNode } from './scriptPath'
import { textCardNodeSize } from './textCardLayout'

export const UNREACHED_FRAME_NODE_TYPE = 'unreachedFrame'
const FRAME_ID_PREFIX = 'unreached-frame:'

export function isUnreachedFrameId(id: string | undefined): boolean {
  return typeof id === 'string' && id.startsWith(FRAME_ID_PREFIX)
}

/** Toutes les suites écrites d'une réplique : réponses, issues de test, `nextNode`. */
function linkedIds(node: ScriptNode): string[] {
  const targets: unknown[] = [node.nextNode]
  for (const choice of Array.isArray(node.choices) ? node.choices : []) {
    if (!choice || typeof choice !== 'object') continue
    targets.push(choice.targetNode)
    for (const outcome of TEST_RESULT_EDGE_CONFIG) targets.push(choice[outcome.field])
  }
  return targets.filter((id): id is string => typeof id === 'string' && !isOpenTarget(id))
}

/**
 * Paquets de répliques jamais atteintes depuis l'ouverture, reliés entre eux dans un sens ou
 * dans l'autre ; chaque paquet garde l'ordre du document. L'ouverture est `START`, sinon la
 * première réplique (comme `shortestScriptPaths`) ; document vide : aucun paquet.
 */
export function findUnreachedGroups(rawNodes: unknown): string[][] {
  const nodes = readNodes(rawNodes)
  if (nodes.length === 0) return []
  const reached = shortestScriptPaths(nodes)
  const unreached = nodes.filter((node) => !reached.has(node.id))
  if (unreached.length === 0) return []

  const parent = new Map(unreached.map((node) => [node.id, node.id]))
  const find = (id: string): string => {
    let root = id
    while (parent.get(root) !== root) root = parent.get(root) as string
    parent.set(id, root)
    return root
  }
  for (const node of unreached) {
    for (const target of linkedIds(node)) {
      if (!parent.has(target)) continue
      const a = find(node.id)
      const b = find(target)
      if (a !== b) parent.set(b, a)
    }
  }
  const groups = new Map<string, string[]>()
  for (const node of unreached) {
    const root = find(node.id)
    const group = groups.get(root)
    if (group) {
      if (!group.includes(node.id)) group.push(node.id)
    } else groups.set(root, [node.id])
  }
  return [...groups.values()]
}

export function unreachedFrameLabel(count: number): string {
  return `▲ JAMAIS ATTEINTES — ${count}`
}

export interface UnreachedFrameData {
  /** Répliques du paquet (barres de test non comptées). */
  count: number
}

/**
 * Nœuds de cadre du canvas, un par paquet : la boîte englobe ses cartes (hauteur du palier
 * « écrire ») et leurs barres de test. Ni sélection, ni glisser, ni lien, ni clic.
 */
export function unreachedFrameNodes(
  groups: readonly string[][],
  canvasNodes: ReadonlyArray<Pick<Node, 'id' | 'type' | 'data' | 'position'>>,
  testParentOf: (testNodeId: string) => string | null,
): Node<UnreachedFrameData>[] {
  if (groups.length === 0) return []
  const groupOf = new Map<string, number>()
  groups.forEach((group, index) => group.forEach((id) => groupOf.set(id, index)))
  const boxes = groups.map(() => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }))
  for (const node of canvasNodes) {
    const owner = node.type === 'testNode' ? testParentOf(node.id) : node.id
    const index = owner === null ? undefined : groupOf.get(owner)
    if (index === undefined) continue
    const size = textCardNodeSize(node)
    const box = boxes[index]
    box.minX = Math.min(box.minX, node.position.x)
    box.minY = Math.min(box.minY, node.position.y)
    box.maxX = Math.max(box.maxX, node.position.x + size.width)
    box.maxY = Math.max(box.maxY, node.position.y + size.height)
  }
  const frames: Node<UnreachedFrameData>[] = []
  boxes.forEach((box, index) => {
    if (!Number.isFinite(box.minX)) return
    const width = box.maxX - box.minX
    const height = box.maxY - box.minY
    frames.push({
      id: `${FRAME_ID_PREFIX}${groups[index][0]}`,
      type: UNREACHED_FRAME_NODE_TYPE,
      position: { x: box.minX, y: box.minY },
      data: { count: groups[index].length },
      style: { width, height, pointerEvents: 'none' },
      zIndex: -1,
      selectable: false,
      draggable: false,
      connectable: false,
      deletable: false,
      focusable: false,
    })
  })
  return frames
}

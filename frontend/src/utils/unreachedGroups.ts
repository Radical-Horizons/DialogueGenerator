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
  /** Répliques du paquet. */
  count: number
  /** Espace libre (px du canvas) jusqu'à la carte voisine du dessus et du dessous ; `Infinity` sans voisine. */
  roomAbove: number
  roomBelow: number
}

interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/**
 * Par contenu de carte : un glisser refait les cadres à chaque image et ne change que des positions,
 * alors qu'estimer la hauteur de 500 cartes prend une vingtaine de millisecondes.
 */
const sizeByData = new WeakMap<object, { width: number; height: number }>()

function cardSize(node: Pick<Node, 'type' | 'data'>): { width: number; height: number } {
  const known = sizeByData.get(node.data)
  if (known) return known
  const size = textCardNodeSize(node)
  sizeByData.set(node.data, size)
  return size
}

/** Espace que les cartes hors du paquet laissent au-dessus et au-dessous de sa boîte. */
function roomAround(box: Box, others: readonly Box[]): Pick<UnreachedFrameData, 'roomAbove' | 'roomBelow'> {
  const room = { roomAbove: Infinity, roomBelow: Infinity }
  for (const other of others) {
    if (other.maxX <= box.minX || other.minX >= box.maxX) continue
    if (other.minY < box.minY) room.roomAbove = Math.min(room.roomAbove, Math.max(0, box.minY - other.maxY))
    if (other.maxY > box.maxY) room.roomBelow = Math.min(room.roomBelow, Math.max(0, other.minY - box.maxY))
  }
  return room
}

/**
 * Nœuds de cadre du canvas, un par paquet : la boîte englobe ses cartes (hauteur du palier
 * « écrire »). Ni sélection, ni glisser, ni lien, ni clic.
 */
export function unreachedFrameNodes(
  groups: readonly string[][],
  canvasNodes: ReadonlyArray<Pick<Node, 'id' | 'type' | 'data' | 'position'>>,
): Node<UnreachedFrameData>[] {
  if (groups.length === 0) return []
  const groupOf = new Map<string, number>()
  groups.forEach((group, index) => group.forEach((id) => groupOf.set(id, index)))
  const boxes: Box[] = groups.map(() => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }))
  const cards = canvasNodes.map((node) => {
    const size = cardSize(node)
    const { x, y } = node.position
    return { group: groupOf.get(node.id), minX: x, minY: y, maxX: x + size.width, maxY: y + size.height }
  })
  for (const card of cards) {
    if (card.group === undefined) continue
    const box = boxes[card.group]
    box.minX = Math.min(box.minX, card.minX)
    box.minY = Math.min(box.minY, card.minY)
    box.maxX = Math.max(box.maxX, card.maxX)
    box.maxY = Math.max(box.maxY, card.maxY)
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
      data: { count: groups[index].length, ...roomAround(box, cards.filter((card) => card.group !== index)) },
      style: { width, height, pointerEvents: 'none' },
      // Au-dessus des cartes : à l'étroit, le libellé déborde sur la première carte du paquet.
      zIndex: 1,
      selectable: false,
      draggable: false,
      connectable: false,
      deletable: false,
      focusable: false,
    })
  })
  return frames
}

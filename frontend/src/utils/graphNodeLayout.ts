/**
 * Placement des barres de test et des nœuds sans position connue, dans la géométrie du graphe de
 * haut en bas. Les cartes ont la leur dans `textCardLayout.ts`.
 */
import type { Node } from 'reactflow'
import { formatNodeLinePreview } from './nodeLinePreview'
import { parseDialogueLine, visibleDialogueBlocks } from './dialogueLineBlocks'

/** Largeur d'une réplique dans cette géométrie. */
export const GRAPH_DIALOGUE_NODE_WIDTH = 280

const TEST_BAR_WIDTH = 200

/**
 * Marge horizontale entre boîtes de nœuds frères pour laisser de la place aux sous-graphes.
 */
export const GRAPH_SIBLING_GAP_X = 64

/** Décalage vertical minimal entre une réplique et ses barres de test. */
const TEST_BAR_MIN_OFFSET_Y = 140
/** Marge verticale minimale sous la boîte parent pour éviter les recouvrements. */
export const GRAPH_PARENT_TO_CHILD_CLEARANCE_Y = 60

const DIALOGUE_NODE_MIN_HEIGHT_PX = 160
/** En-tête, pied et marges, puis 12,5 px × 1,45 par ligne sur 256 px utiles. */
const DIALOGUE_NODE_CHROME_PX = 101
const DIALOGUE_NODE_LINE_PX = 18
const DIALOGUE_NODE_CHARS_PER_LINE = 40
const DIALOGUE_NODE_PENDING_PX = 44

function estimateDialogueNodeHeight(node: Node): number {
  const data = (node.data ?? {}) as { line?: string; status?: string }
  // Sur l'aperçu et non sur la réplique entière, qui repousserait la barre de centaines de px.
  const preview = typeof data.line === 'string' ? formatNodeLinePreview(data.line.trim()) : ''
  // Chaque passage narration/parole (`DialogueLineText`) et chaque saut de ligne ouvre une ligne.
  const textLines = visibleDialogueBlocks(parseDialogueLine(preview))
    .flatMap((block) => block.text.split('\n'))
    .reduce(
      (total, segment) =>
        total + Math.max(1, Math.ceil(segment.length / DIALOGUE_NODE_CHARS_PER_LINE)),
      0
    )
  return Math.max(
    DIALOGUE_NODE_MIN_HEIGHT_PX,
    DIALOGUE_NODE_CHROME_PX +
      textLines * DIALOGUE_NODE_LINE_PX +
      (data.status === 'pending' ? DIALOGUE_NODE_PENDING_PX : 0)
  )
}

/** Hauteur mesurée d'une réplique, sinon estimée sur son texte. */
export function dialogueNodeHeight(node: Node): number {
  const measured = (node as Node & { measured?: { height?: number } }).measured?.height
  if (typeof measured === 'number' && measured > 0) return measured
  if (typeof node.height === 'number' && node.height > 0) return node.height
  return estimateDialogueNodeHeight(node)
}

/**
 * Place (coin haut gauche) d'une barre de test sous sa réplique : rangée centrée sur la réplique,
 * sous sa hauteur mesurée ou estimée pour ne jamais la recouvrir.
 */
export function testBarPosition(
  dialogueNode: Node,
  siblingIndex: number,
  siblingCount: number,
): { x: number; y: number } {
  const { x, y } = dialogueNode.position
  const offset = (siblingIndex - (siblingCount - 1) / 2) * (TEST_BAR_WIDTH + GRAPH_SIBLING_GAP_X)
  return {
    x: x + (GRAPH_DIALOGUE_NODE_WIDTH - TEST_BAR_WIDTH) / 2 + offset,
    y:
      y +
      Math.max(TEST_BAR_MIN_OFFSET_Y, dialogueNodeHeight(dialogueNode) + GRAPH_PARENT_TO_CHILD_CLEARANCE_Y),
  }
}

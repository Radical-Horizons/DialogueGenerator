/**
 * Placement des barres de test et des nœuds sans position connue, dans la géométrie du graphe de
 * haut en bas. Les cartes ont la leur dans `textCardLayout.ts`.
 */
import type { Node } from 'reactflow'
import { formatNodeLinePreview } from './nodeLinePreview'
import { parseDialogueLine, visibleDialogueBlocks } from './dialogueLineBlocks'

/** Largeur d'une réplique dans cette géométrie. */
export const GRAPH_DIALOGUE_NODE_WIDTH = 280

/** Largeur d'une barre de test. */
export const GRAPH_TEST_NODE_WIDTH = 200

/**
 * Marge horizontale entre boîtes de nœuds frères pour laisser de la place aux sous-graphes.
 */
export const GRAPH_SIBLING_GAP_X = 64

/** Pas entre colonnes pour des barres de test frères (largeur barre + marge). */
export const GRAPH_TEST_NODE_COLUMN_STEP = GRAPH_TEST_NODE_WIDTH + GRAPH_SIBLING_GAP_X

/**
 * Pas entre colonnes pour des enfants de type dialogue (largeur carte + marge).
 */
export const GRAPH_SIBLING_COLUMN_STEP = GRAPH_DIALOGUE_NODE_WIDTH + GRAPH_SIBLING_GAP_X

/** Décalage vertical standard parent → enfant (dialogue ou barre de test). */
export const GRAPH_OFFSET_PARENT_TO_CHILD_Y = 140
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
 * Calcule l'abscisse (top-left) d'un nœud enfant centré sous le parent, avec frères espacés.
 *
 * @param params.parentX - Abscisse du coin supérieur gauche du parent.
 * @param params.parentWidth - Largeur du parent.
 * @param params.childWidth - Largeur de l'enfant à placer.
 * @param params.siblingIndex - Index du frère dans la rangée (0 … siblingCount - 1).
 * @param params.siblingCount - Nombre de frères sur la même rangée.
 * @param params.columnStep - Pas horizontal optionnel (défaut : GRAPH_SIBLING_COLUMN_STEP).
 * @returns Abscisse du coin supérieur gauche de l'enfant.
 */
export function childNodeTopLeftX(params: {
  parentX: number
  parentWidth: number
  childWidth: number
  siblingIndex: number
  siblingCount: number
  columnStep?: number
}): number {
  const step = params.columnStep ?? GRAPH_SIBLING_COLUMN_STEP
  const parentCenter = params.parentX + params.parentWidth / 2
  const offset =
    params.siblingCount <= 1
      ? 0
      : (params.siblingIndex - (params.siblingCount - 1) / 2) * step
  return parentCenter - params.childWidth / 2 + offset
}

/**
 * Calcule l'ordonnée (top-left) d'un enfant sous le parent en tenant compte
 * de la hauteur réelle/estimée du parent pour éviter les recouvrements verticaux.
 */
export function childNodeTopLeftY(params: {
  parentY: number
  parentHeight: number
  minimumOffset?: number
  clearanceY?: number
}): number {
  const minimumOffset = params.minimumOffset ?? GRAPH_OFFSET_PARENT_TO_CHILD_Y
  const clearanceY = params.clearanceY ?? GRAPH_PARENT_TO_CHILD_CLEARANCE_Y
  return params.parentY + Math.max(minimumOffset, params.parentHeight + clearanceY)
}

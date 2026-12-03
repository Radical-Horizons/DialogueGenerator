/**
 * « N MOTS · ≈ N MIN » de la barre d'état d'une scène (story 20.5, board `Main`) :
 * mots des répliques et des réponses, lus à 200 mots par minute.
 */
import { isDialogueGraphNode, type DramatisGraphNode } from './sceneDramatis'

export const READING_WORDS_PER_MINUTE = 200

const WORD = /[\p{L}\p{N}_]+/gu

export function countWords(text: unknown): number {
  if (typeof text !== 'string' || !text) return 0
  return text.match(WORD)?.length ?? 0
}

function countLineAndChoices(line: unknown, choices: unknown): number {
  let words = countWords(line)
  if (!Array.isArray(choices)) return words
  for (const choice of choices) {
    if (choice && typeof choice === 'object') words += countWords((choice as { text?: unknown }).text)
  }
  return words
}

/** Mots des répliques et des réponses ; les barres de test et la fin ne sont pas du texte. */
export function countSceneWords(nodes: readonly DramatisGraphNode[]): number {
  let words = 0
  for (const node of nodes) {
    if (!isDialogueGraphNode(node)) continue
    words += countLineAndChoices(node.data?.line, node.data?.choices)
  }
  return words
}

/**
 * Même compte sur les nœuds du document Unity (`document.nodes`) : sans positions, il ne
 * change pas à chaque image d'un glisser. Le document ne contient ni barres de test ni fin.
 */
export function countDocumentWords(nodes: unknown): number {
  if (!Array.isArray(nodes)) return 0
  let words = 0
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
    const { line, choices } = node as { line?: unknown; choices?: unknown }
    words += countLineAndChoices(line, choices)
  }
  return words
}

/** Minutes de lecture arrondies ; une scène écrite ne se lit jamais en « 0 min ». */
export function readingMinutes(words: number): number {
  if (words <= 0) return 0
  return Math.max(1, Math.round(words / READING_WORDS_PER_MINUTE))
}

/** Milliers séparés par une espace insécable, comme « 3 887 MOTS » du board. */
function groupThousands(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function formatSceneReading(words: number): string {
  return `${groupThousands(words)} ${words === 1 ? 'MOT' : 'MOTS'} · ≈ ${groupThousands(readingMinutes(words))} MIN`
}

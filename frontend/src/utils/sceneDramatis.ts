/**
 * Rôles PJ/PNJ Alteir — miroir de services/scene_dramatis.py
 */
import { comparableText } from './textFolding'

export const PLAYABLE_CHARACTERS = [
  'Uresaïr',
  "L'Éthérée",
  'Vethraak',
  'Eonundé Alinen-Egan',
] as const

export type PlayableCharacter = (typeof PLAYABLE_CHARACTERS)[number]

export const DEFAULT_PLAYER_CHARACTER: PlayableCharacter = "L'Éthérée"

const firstWord = (name: string) => comparableText(name).split(/\s+/)[0]

/** Personnages que l'Éthérée peut posséder : tous les jouables sauf elle. */
const POSSESSED_KEYS = new Set(
  PLAYABLE_CHARACTERS.filter((name) => name !== DEFAULT_PLAYER_CHARACTER).map(firstWord),
)

/**
 * PJ possédé de la scène, dont on suit respect et influence envers l'Éthérée : le PJ de la fiche,
 * sinon le premier possédable parmi ses PNJ. Le document ne dit pas à qui va un delta : une seule
 * paire de jauges par scène.
 */
export function possessedCharacter(
  playerName: string | null | undefined,
  npcNames: ReadonlyArray<string | null | undefined>,
): string | null {
  const found = [playerName, ...npcNames].find((name) => name?.trim() && POSSESSED_KEYS.has(firstWord(name.trim())))
  return found?.trim() ?? null
}

const FORBIDDEN_NPC_NAMES = ["L'Éthérée"]

export function isPlayableCharacter(name: string | null | undefined): boolean {
  if (!name?.trim()) return false
  const key = comparableText(name)
  return PLAYABLE_CHARACTERS.some((p) => comparableText(p) === key)
}

export function isForbiddenNpc(name: string | null | undefined): boolean {
  if (!name?.trim()) return false
  const key = speakerKey(name)
  return FORBIDDEN_NPC_NAMES.some((f) => speakerKey(f) === key)
}

/** Nœud du graphe tel que le lit la résolution PJ/PNJ (sous-ensemble de `reactflow.Node`). */
export interface DramatisGraphNode {
  id: string
  type?: string
  data?: Record<string, unknown> | null
}

export function isDialogueGraphNode(node: DramatisGraphNode): boolean {
  if (node.type === 'dialogueNode') return true
  if (node.type) return false
  return typeof node.data?.line === 'string'
}

function choicesOf(node: DramatisGraphNode): Array<Record<string, unknown>> {
  const raw = node.data?.choices
  return Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []
}

/**
 * Nœud de dialogue d'où part une génération : le nœud lui-même, ou celui qui porte
 * le choix d'une barre de test (`test-node-<id>-choice-<i>` ou `test:<choiceId>`).
 */
export function findParentDialogueNode(
  nodes: DramatisGraphNode[],
  parentNodeId: string | null | undefined,
): DramatisGraphNode | undefined {
  if (!parentNodeId) return undefined
  if (parentNodeId.startsWith('test:')) {
    const choiceId = parentNodeId.slice('test:'.length)
    return nodes.find(
      (n) =>
        isDialogueGraphNode(n) &&
        choicesOf(n).some((c, i) => (c?.choiceId ?? `__idx_${i}`) === choiceId),
    )
  }
  if (parentNodeId.startsWith('test-node-')) {
    const rest = parentNodeId.slice('test-node-'.length)
    const cut = rest.lastIndexOf('-choice-')
    if (cut <= 0) return undefined
    const dialogueId = rest.slice(0, cut)
    return nodes.find((n) => n.id === dialogueId)
  }
  return nodes.find((n) => n.id === parentNodeId)
}

function validDialogueSpeaker(speaker: unknown): string | null {
  if (typeof speaker !== 'string') return null
  const name = speaker.trim()
  if (!name || name === 'PNJ' || isForbiddenNpc(name)) return null
  return name
}

/** Mot le plus long du nom, sans accents : « L'Éthérée » → « etheree ». */
function mentionKey(name: string): string {
  const words = comparableText(name).split(/[^a-z0-9]+/).filter(Boolean)
  return words.reduce((longest, w) => (w.length > longest.length ? w : longest), '')
}

const PLAYABLE_MENTIONS = PLAYABLE_CHARACTERS.map(
  (name) => new RegExp(`(^|[^a-z0-9])${mentionKey(name)}(?=[^a-z0-9]|$)`, 'g'),
)

/**
 * Par contenu de carte : à 500 répliques, relire toute la scène à chaque touche coûtait la moitié
 * de la frappe. Seule la carte écrite change de `data`.
 */
const mentionsByData = new WeakMap<object, number[]>()

/** Mentions de chaque personnage jouable dans une réplique et ses réponses, dans l'ordre de `PLAYABLE_CHARACTERS`. */
function playableMentions(node: DramatisGraphNode): number[] {
  const data = node.data ?? {}
  const known = mentionsByData.get(data)
  if (known) return known
  const text = comparableText(
    [data.line, ...choicesOf(node).map((choice) => choice?.text)]
      .filter((part) => typeof part === 'string')
      .join('\n'),
  )
  const counts = PLAYABLE_MENTIONS.map((pattern) => text.match(pattern)?.length ?? 0)
  mentionsByData.set(data, counts)
  return counts
}

/** Clé de comparaison d'un locuteur : casse, accents, apostrophes et espaces neutralisés. */
export function speakerKey(name: unknown): string {
  if (typeof name !== 'string') return ''
  return comparableText(name)
}

/** PJ et PNJ que le dialogue permet de lire ; `null` quand il ne le dit pas. */
export interface DialogueDramatis {
  playerCharacterId: string | null
  npcSpeakerId: string | null
}

/**
 * PJ et PNJ lus dans le seul dialogue, sans repli.
 *
 * Le PNJ est le locuteur du nœud parent (à défaut le plus fréquent), le PJ est le
 * personnage jouable que les répliques et réponses nomment le plus.
 */
export function readDialogueDramatis(options: {
  nodes: DramatisGraphNode[]
  parentNodeId: string | null | undefined
  /** PNJ déjà connu (fiche de scène) : il remplace la lecture des locuteurs. */
  npcSpeakerId?: string | null
  /** Autres personnages que le PJ ne peut pas être. */
  notPlayer?: string[]
}): DialogueDramatis {
  const { nodes, parentNodeId } = options
  const dialogueNodes = nodes.filter(isDialogueGraphNode)

  let npc: string | null = options.npcSpeakerId?.trim() || null
  if (!npc) npc = validDialogueSpeaker(findParentDialogueNode(nodes, parentNodeId)?.data?.speaker)
  if (!npc) {
    const counts = new Map<string, number>()
    for (const node of dialogueNodes) {
      const speaker = validDialogueSpeaker(node.data?.speaker)
      if (speaker) counts.set(speaker, (counts.get(speaker) ?? 0) + 1)
    }
    let best = 0
    for (const [speaker, count] of counts) {
      if (count > best) {
        best = count
        npc = speaker
      }
    }
  }

  const excluded = new Set([npc, ...(options.notPlayer ?? [])].map(speakerKey))
  const mentions = dialogueNodes.map(playableMentions)
  let player: string | null = null
  let bestMentions = 0
  for (const [index, candidate] of PLAYABLE_CHARACTERS.entries()) {
    if (excluded.has(speakerKey(candidate))) continue
    const total = mentions.reduce((sum, counts) => sum + counts[index], 0)
    if (total > bestMentions) {
      bestMentions = total
      player = candidate
    }
  }
  return { playerCharacterId: player, npcSpeakerId: npc }
}

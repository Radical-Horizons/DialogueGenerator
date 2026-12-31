/**
 * Dernière réplique travaillée d'une scène : le Graphe s'ouvre dessus quand la scène entière ne se
 * lirait pas. État d'interface de ce navigateur, jamais dans le document.
 */
import type { Node } from 'reactflow'
import { normalizeDialogueFilenameKey } from './formatDialogueTitle'
import { safeStorage } from './safeStorage'
import { openingNode } from './scriptPath'
import { cardIdOf } from './textCardGraph'

const LAST_REPLY_STORAGE_PREFIX = 'ui.lastReply.'

const storageKey = (sceneId: string) => `${LAST_REPLY_STORAGE_PREFIX}${normalizeDialogueFilenameKey(sceneId)}`

export function writeLastReply(sceneId: string, nodeId: string): void {
  safeStorage.setItem(storageKey(sceneId), nodeId)
}

/** Carte où ouvrir la scène : la dernière travaillée si elle existe encore, sinon l'ouverture. */
export function openingCardId(sceneId: string, nodes: Node[]): string | null {
  const last = safeStorage.getItem(storageKey(sceneId))
  if (last && nodes.some((node) => node.id === last)) return cardIdOf(last, nodes)
  return openingNode(nodes)?.id ?? null
}

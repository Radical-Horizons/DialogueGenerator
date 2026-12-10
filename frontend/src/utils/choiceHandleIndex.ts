/**
 * Ports de réponse du graphe : `choice:<clé>` (ou `choice-N`, ancien format) et, sur les cartes de
 * la scène, `choice:<clé>:<issue>` pour chaque issue d'une réponse testée (story 20.8).
 */
import { outcomeOfHandle, type TestOutcomeHandle } from './graphEdgeBuilders'

type PortNodes = Array<{ id: string; data?: { choices?: Array<{ choiceId?: string }> } }>

export function choicePortId(choiceKey: string): string {
  return `choice:${choiceKey}`
}

export function outcomePortId(choiceKey: string, outcome: TestOutcomeHandle): string {
  return `choice:${choiceKey}:${outcome}`
}

function findChoiceIndex(sourceNodeId: string, choiceKey: string, nodes: PortNodes): number | undefined {
  const choices = nodes.find((n) => n.id === sourceNodeId)?.data?.choices ?? []
  const index = choices.findIndex((c, i) => (c?.choiceId ?? `__idx_${i}`) === choiceKey)
  if (index >= 0) return index
  const legacy = /^__idx_(\d+)$/.exec(choiceKey)
  return legacy ? Number(legacy[1]) : undefined
}

/** Réponse et issue visées par un port ; `outcome` absent pour un port de réponse entière. */
export function parseChoicePort(
  sourceNodeId: string,
  sourceHandleId: string,
  nodes: PortNodes
): { choiceIndex: number; outcome?: TestOutcomeHandle } | undefined {
  if (sourceHandleId.startsWith('choice-')) {
    const index = parseInt(sourceHandleId.slice('choice-'.length), 10)
    return Number.isNaN(index) ? undefined : { choiceIndex: index }
  }
  if (!sourceHandleId.startsWith('choice:')) return undefined
  const key = sourceHandleId.slice('choice:'.length)
  // La clé entière d'abord : rien n'interdit à un `choiceId` importé de finir comme une issue.
  const whole = findChoiceIndex(sourceNodeId, key, nodes)
  if (whole !== undefined) return { choiceIndex: whole }
  const outcome = outcomeOfHandle(sourceHandleId)?.handleId
  if (!outcome) return undefined
  const index = findChoiceIndex(sourceNodeId, key.slice(0, -(outcome.length + 1)), nodes)
  return index === undefined ? undefined : { choiceIndex: index, outcome }
}

/** Index de la réponse d'un port, issue comprise. */
export function getChoiceIndexFromSourceHandle(
  sourceNodeId: string,
  sourceHandleId: string,
  nodes: PortNodes
): number | undefined {
  return parseChoicePort(sourceNodeId, sourceHandleId, nodes)?.choiceIndex
}

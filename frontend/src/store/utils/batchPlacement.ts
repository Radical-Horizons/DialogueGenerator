/**
 * Résultats d'une sélection multiple (FR88) face à la scène du moment (story 10.5) : une réponse a pu
 * disparaître ou changer de rang (suppression, version restaurée). Elle se retrouve par sa clé ; un
 * texte dont la place a disparu devient un texte sans place, jamais perdu.
 */
import type { Node } from 'reactflow'
import type { BatchGenerateParentItem, BatchGenerateSuggestedConnection } from '../../api/batchNodeGeneration'
import type { TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { useGraphStore } from '../graphStore'
import { useReceivedTextsStore, type UnplacedReason } from '../receivedTexts'
import { resolveTargetIndex } from '../writeSlot/targets'

type BatchNode = BatchGenerateParentItem['nodes'][number]
type BatchResult = { nodes: BatchNode[]; suggested_connections: BatchGenerateSuggestedConnection[] }

const TEST_BAR_CHOICE = /^(test-node-.*-choice-)(\d+)$/

/** Clés des réponses d'une réplique, à relever quand le lot part. */
export function choiceKeysOfNode(nodeId: string): string[] {
  const choices = useGraphStore.getState().nodes.find((node) => node.id === nodeId)?.data?.choices
  return Array.isArray(choices) ? choices.map((choice, index) => choiceKeyOf(choice, index)) : []
}

/** Liaison remise au rang actuel de sa réponse, ou `null` si cette place n'est plus à écrire. */
function placeConnection(
  nodes: readonly Node[],
  parentId: string,
  keys: string[],
  connection: BatchGenerateSuggestedConnection,
): BatchGenerateSuggestedConnection | null {
  if (connection.connection_type === 'nextNode') {
    return resolveTargetIndex(nodes, parentId, null, null) === null ? connection : null
  }
  if (connection.connection_type?.startsWith('test-')) {
    const from = connection.from ?? connection.from_node ?? ''
    const bar = TEST_BAR_CHOICE.exec(from)
    if (!bar) return connection
    const outcome = connection.connection_type.slice('test-'.length) as TestOutcomeHandle
    const index = resolveTargetIndex(nodes, parentId, keys[Number(bar[2])] ?? `__idx_${bar[2]}`, outcome)
    return typeof index === 'number' ? { ...connection, from: `${bar[1]}${index}` } : null
  }
  const rank = connection.via_choice_index
  if (typeof rank !== 'number') return connection
  const index = resolveTargetIndex(nodes, parentId, keys[rank] ?? `__idx_${rank}`, null)
  return typeof index === 'number' ? { ...connection, via_choice_index: index } : null
}

/** Ce qui a encore sa place dans la scène ouverte, et les textes qui n'en ont plus. */
export function placeBatchResult(
  parentId: string,
  keys: string[],
  result: BatchResult,
): { placed: BatchResult; unplaced: BatchNode[]; reason: UnplacedReason } {
  const { nodes } = useGraphStore.getState()
  if (!nodes.some((node) => node.id === parentId)) return { placed: { nodes: [], suggested_connections: [] }, unplaced: result.nodes, reason: 'gone' }
  const lost = new Set<string>()
  const connections: BatchGenerateSuggestedConnection[] = []
  for (const connection of result.suggested_connections) {
    const kept = placeConnection(nodes, parentId, keys, connection)
    if (kept) connections.push(kept)
    else lost.add(connection.to ?? connection.to_node ?? '')
  }
  return {
    placed: { nodes: result.nodes.filter((node) => !lost.has(node.id)), suggested_connections: connections },
    unplaced: result.nodes.filter((node) => lost.has(node.id)),
    reason: 'target',
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function keepUnplacedNodes(dialogueId: string | null, nodes: BatchNode[], reason: UnplacedReason): void {
  if (!dialogueId) return
  for (const node of nodes) {
    const choices = (Array.isArray(node.choices) ? node.choices : [])
      .map((choice) => text((choice as { text?: unknown } | null)?.text))
      .filter((choice) => choice.trim())
    if (!text(node.line).trim() && choices.length === 0) continue
    useReceivedTextsStore.getState().keep({
      id: `${dialogueId}|${node.id}`,
      dialogueId,
      reason,
      speaker: text(node.speaker),
      title: text(node.title),
      line: text(node.line),
      choices,
      costUsd: null,
    })
  }
}

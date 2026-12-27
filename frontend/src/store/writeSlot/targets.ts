/**
 * Ce qu'un emplacement vise dans le graphe ouvert : réponse, issue ou suite, retrouvée par l'identité
 * de la réponse et jamais par son rang (story 20.29). Lecture seule du graphe.
 */
import { useGraphStore } from '../graphStore'
import { openDialogueId } from '../utils/dialogueOrigin'
import type { SceneLotSlotRef } from '../../api/sceneLots'
import { choiceHasNonemptyTest, isIntendedEnd, isOpenTarget } from '../../utils/graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { choiceKeyOf, stableChoiceId } from '../../utils/stableChoiceId'
import { estimateTextCardHeight, textCardChildPosition, textCardsDirection } from '../../utils/textCardLayout'
import type { WriteTarget } from './documentWrites'
import { OPENING_NODE_ID, type ScriptOutcome } from '../../utils/scriptPath'
import type { ReplyContent, ReplySource, WriteSlotTarget } from './model'

export function currentDialogueId(): string | null {
  return openDialogueId(useGraphStore.getState())
}

/** Cible de « taper » (même création reliée que l'emplacement du Script). */
export function toWriteTarget(target: WriteSlotTarget): WriteTarget {
  const outcome =
    target.outcome === null
      ? null
      : (TEST_RESULT_EDGE_CONFIG.findIndex(({ handleId }) => handleId === target.outcome) as ScriptOutcome)
  return { parentNodeId: target.parentNodeId, choiceIndex: target.choiceIndex, outcome, speaker: target.speaker }
}

/**
 * Place de la suite d'une réponse sur le canvas : à droite du parent, dans la rangée de
 * la réponse (mêmes calculs qu'une génération).
 */
export function slotChildPosition(target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex'>): { x: number; y: number } | undefined {
  const state = useGraphStore.getState()
  const parent = state.nodes.find((node) => node.id === target.parentNodeId)
  if (!parent) return undefined
  const choices = (parent.data?.choices ?? []) as Array<{ targetNode?: string }>
  const heights = choices.map((choice) => {
    const existing = state.nodes.find((node) => node.id === choice?.targetNode)
    return estimateTextCardHeight(existing ?? { data: {} })
  })
  return textCardChildPosition({
    parent,
    siblingIndex: target.choiceIndex ?? 0,
    siblingHeights: heights,
    spacingMode: state.layoutSpacingMode,
    direction: textCardsDirection(state.layout),
  })
}

/** Titre, réplique et réponses du nœud, copiés (une option quittée garde ses retouches et liens). */
export function nodeContentOf(nodeId: string): ReplyContent | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node || node.type !== 'dialogueNode') return null
  const data = (node.data ?? {}) as { title?: unknown; line?: unknown; choices?: unknown }
  return {
    title: typeof data.title === 'string' ? data.title : '',
    line: typeof data.line === 'string' ? data.line : '',
    choices: Array.isArray(data.choices)
      ? (JSON.parse(JSON.stringify(data.choices)) as Record<string, unknown>[])
      : [],
  }
}

/**
 * Ce qu'une option remet dans le nœud : titre, réplique et réponses seulement ; une suite ou une
 * issue retirée depuis que l'option a été quittée ne se relie plus (suite → `END`, issue vidée).
 */
export function restorableContent(option: ReplyContent): ReplyContent {
  const ids = new Set(useGraphStore.getState().nodes.map((node) => node.id))
  const gone = (value: unknown) => typeof value === 'string' && value !== 'END' && !ids.has(value)
  return {
    title: option.title,
    line: option.line,
    choices: option.choices.map((choice) => {
      const next: Record<string, unknown> = { ...choice }
      if (gone(next.targetNode)) next.targetNode = 'END'
      for (const { field } of TEST_RESULT_EDGE_CONFIG) if (gone(next[field])) delete next[field]
      return next
    }),
  }
}

/** La cible d'une réponse est-elle encore à écrire ? Une carte absente compte comme vide. */
function isFreeTarget(target: unknown): boolean {
  if (typeof target !== 'string' || isOpenTarget(target)) return true
  return !useGraphStore.getState().nodes.some((node) => node.id === target)
}

/**
 * Index de la réponse visée, résolu dans le graphe actuel : `undefined` si elle a disparu, ou si
 * elle n'attend plus de suite (`expected` = id de la réplique qu'elle doit porter, pour une variante).
 */
export function resolveTargetIndex(
  parentNodeId: string,
  choiceKey: string | null,
  outcome: TestOutcomeHandle | null,
  expected: string | null = null,
): number | null | undefined {
  const parent = useGraphStore.getState().nodes.find((node) => node.id === parentNodeId)
  if (!parent) return undefined
  const data = (parent.data ?? {}) as { choices?: unknown; nextNode?: unknown }
  const choices = Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : []
  const holds = (value: unknown) => (expected === null ? isFreeTarget(value) : value === expected)
  if (choiceKey === null) {
    if (choices.length > 0) return undefined
    return holds(data.nextNode) ? null : undefined
  }
  let index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === choiceKey)
  if (index < 0) {
    // Réponse alors sans identifiant : une version restaurée la rend avec celui que
    // l'enregistrement lui a donné.
    const unnamed = /^__idx_(\d+)$/.exec(choiceKey)
    const savedKey = unnamed ? stableChoiceId(parentNodeId, Number(unnamed[1])) : null
    index = choices.findIndex((choice) => savedKey !== null && choice?.choiceId === savedKey)
  }
  if (index < 0) return undefined
  const choice = choices[index]
  if (outcome) {
    const field = TEST_RESULT_EDGE_CONFIG.find(({ handleId }) => handleId === outcome)?.field
    return field && choiceHasNonemptyTest(choice) && holds(choice[field]) ? index : undefined
  }
  if (choiceHasNonemptyTest(choice)) return undefined
  return holds(choice.targetNode) ? index : undefined
}

export function choicesOf(nodeId: string): Record<string, unknown>[] | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  if (!node || node.type !== 'dialogueNode') return null
  const choices = node.data?.choices
  return Array.isArray(choices) ? (choices as Record<string, unknown>[]) : []
}

/**
 * Répliques reliées par les réponses, les issues ou la suite directe de ce nœud : une nouvelle
 * version les détache. `reversible` : l'option quittée garde ses réponses, pas la suite directe.
 */
export function linkedContinuations(nodeId: string): { count: number; reversible: boolean } {
  const { nodes } = useGraphStore.getState()
  const linked = new Set<unknown>()
  for (const choice of choicesOf(nodeId) ?? []) {
    if (choiceHasNonemptyTest(choice)) for (const { field } of TEST_RESULT_EDGE_CONFIG) linked.add(choice[field])
    else linked.add(choice.targetNode)
  }
  const next = nodes.find((node) => node.id === nodeId)?.data?.nextNode
  const isNode = (id: unknown) => nodes.some((node) => node.id === id)
  const direct = isNode(next)
  if (direct) linked.add(next)
  return { count: [...linked].filter(isNode).length, reversible: !direct }
}

/** « 4 ISSUES » : la réponse visée est testée et aucune issue n'est nommée. */
export function isGroupTarget(target: Pick<WriteSlotTarget, 'parentNodeId' | 'choiceIndex' | 'outcome'>): boolean {
  if (target.choiceIndex === null || target.outcome !== null) return false
  const choice = choicesOf(target.parentNodeId)?.[target.choiceIndex]
  return Boolean(choice) && choiceHasNonemptyTest(choice as Record<string, unknown>)
}

/** Issues encore à écrire d'une réponse testée, dans l'ordre des issues. */
export function freeOutcomesOf(parentNodeId: string, choiceIndex: number): TestOutcomeHandle[] {
  const choice = choicesOf(parentNodeId)?.[choiceIndex]
  if (!choice || !choiceHasNonemptyTest(choice)) return []
  return TEST_RESULT_EDGE_CONFIG.filter(({ field }) => isFreeTarget(choice[field])).map(({ handleId }) => handleId)
}

/**
 * Première cible ouverte d'une réplique : réponse sans suite, sinon issue vide (« 4 ISSUES » si
 * aucune n'est écrite), sinon « SUITE » d'une réplique sans réponse ; `null` : rien à écrire.
 */
export function firstOpenTarget(nodeId: string): WriteSlotTarget | null {
  const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
  const choices = choicesOf(nodeId)
  if (!node || !choices) return null
  const speaker = typeof node.data?.speaker === 'string' ? node.data.speaker : ''
  const open = choices.findIndex(
    (choice) => !choiceHasNonemptyTest(choice) && !isIntendedEnd(choice) && isFreeTarget(choice.targetNode),
  )
  if (open >= 0) return { parentNodeId: nodeId, choiceIndex: open, outcome: null, speaker }
  for (const [index, choice] of choices.entries()) {
    if (!choiceHasNonemptyTest(choice)) continue
    const free = freeOutcomesOf(nodeId, index)
    if (free.length === 0) continue
    const outcome = free.length === TEST_RESULT_EDGE_CONFIG.length ? null : free[0]
    return { parentNodeId: nodeId, choiceIndex: index, outcome, speaker }
  }
  if (choices.length === 0 && isFreeTarget(node.data?.nextNode)) {
    return { parentNodeId: nodeId, choiceIndex: null, outcome: null, speaker }
  }
  return null
}

export function slotRef(parentNodeId: string, choiceKey: string, outcome: TestOutcomeHandle | null): SceneLotSlotRef {
  return {
    parent_node_id: parentNodeId,
    choice_key: choiceKey,
    outcome_rank: outcome === null ? null : TEST_RESULT_EDGE_CONFIG.findIndex(({ handleId }) => handleId === outcome),
  }
}

/** Consigne qu'une réplique d'avant l'emplacement à écrire porte dans le document. */
export function lastInstructionsOf(nodeId: string): string {
  const data = useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data
  return typeof data?.lastGenerationInstructions === 'string' ? data.lastGenerationInstructions : ''
}

/** D'où vient une réplique existante : la réponse, l'issue ou la suite qui y mène. */
export function sourceOfNode(nodeId: string): ReplySource | null {
  const { nodes } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node) return null
  const speaker = typeof node.data?.speaker === 'string' ? node.data.speaker : ''
  for (const parent of nodes) {
    if (parent.type !== 'dialogueNode' || parent.id === nodeId) continue
    const data = (parent.data ?? {}) as { choices?: unknown; nextNode?: unknown }
    const choices = Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : []
    if (choices.length === 0 && data.nextNode === nodeId) {
      return { kind: 'continuation', parentNodeId: parent.id, choiceKey: null, outcome: null, speaker }
    }
    for (const [index, choice] of choices.entries()) {
      const choiceKey = choiceKeyOf(choice, index)
      if (choice?.targetNode === nodeId) {
        return { kind: 'continuation', parentNodeId: parent.id, choiceKey, outcome: null, speaker }
      }
      const outcome = TEST_RESULT_EDGE_CONFIG.find(({ field }) => choice?.[field] === nodeId)
      if (outcome) {
        return { kind: 'continuation', parentNodeId: parent.id, choiceKey, outcome: outcome.handleId, speaker }
      }
    }
  }
  return nodeId === OPENING_NODE_ID ? { kind: 'opening', speaker } : null
}

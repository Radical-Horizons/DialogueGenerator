/**
 * Options d'une réplique générée, à l'arrivée d'un texte : une variante s'ajoute et s'affiche, un
 * texte retrouvé au retour dans la scène s'ajoute sans rien changer à la réplique. Les gestes de
 * l'auteur sur ces options sont dans `optionGestures.ts`.
 */
import type { Node } from 'reactflow'
import { MAX_REPLY_OPTIONS } from '../../utils/editJournalModel'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import { useLLMStore } from '../llmStore'
import type { UnplacedReason } from '../receivedTexts'
import {
  authorInstruction,
  generatedKey,
  intentionField,
  metaOfResult,
  receivedContent,
  receivedOf,
  resultNodeOf,
  writtenInstruction,
  type JobMeta,
  type ReplyContent,
  type ReplyOption,
  type ReplyOptions,
  type WriteSlotGeneration,
} from './model'
import { omitKey, patchReply, withShownOption, type SlotStore } from './state'
import { lastInstructionsOf, nodeContentOf, resolveTargetIndex, restorableContent, sourceOfNode } from './targets'

/** Résultat reçu mais non posé : cible changée, réplique retirée, options déjà au plafond. */
export type UnappliedOutcome = Exclude<UnplacedReason, 'request'>

/** L'option que ce job a écrite. */
export function optionOf(
  content: ReplyContent,
  generation: Pick<WriteSlotGeneration, 'instructions' | 'model'>,
  meta: JobMeta,
): ReplyOption & { model: string } {
  return {
    ...content,
    instructions: generation.instructions,
    ...meta,
    model: generation.model ?? useLLMStore.getState().model,
    received: receivedOf(content),
  }
}

export function createReplyOptions(store: SlotStore) {
  /** Réponses déjà nommées : dans le nœud, dans ses options, et sous une suite en cours d'écriture. */
  const takenChoiceKeys = (reply: ReplyOptions, current: ReplyContent): Set<string> =>
    new Set([
      ...[current, ...reply.options].flatMap(({ choices }) => choices.map(choiceKeyOf)),
      ...Object.values(store.getState().generations)
        .filter(({ target }) => target.parentNodeId === reply.nodeId)
        .flatMap(({ choiceKey }) => (choiceKey === null ? [] : [choiceKey])),
    ])

  /** Le texte actuel de la réplique devient son option 1, si elle n'en a pas encore. */
  const seedReply = (nodes: readonly Node[], dialogueId: string, nodeId: string): boolean => {
    const gk = generatedKey(dialogueId, nodeId)
    const { replies, generated } = store.getState()
    if (replies[gk]) return true
    const source = sourceOfNode(nodes, nodeId)
    const content = nodeContentOf(nodes, nodeId)
    if (!source || !content) return false
    const provenance = generated[gk]
    const seed: ReplyOption = {
      ...content,
      instructions: lastInstructionsOf(nodes, nodeId),
      costUsd: provenance?.costUsd ?? 0,
      durationMs: provenance?.durationMs ?? 0,
      callId: null,
      received: provenance ? { line: provenance.line, choices: provenance.choices } : null,
      seed: true,
    }
    store.setState((state) => ({
      replies: { ...state.replies, [gk]: { dialogueId, nodeId, source, options: [seed], shown: 0, folded: false } },
    }))
    return true
  }

  /**
   * Option reçue d'une variante, dialogue ouvert : ajoutée (ou à la place de celle que Réessayer
   * vise) puis affichée, l'option quittée gardant le nœud tel qu'il est.
   */
  const applyVariant = (
    key: string,
    generation: WriteSlotGeneration,
    raw: Record<string, unknown> | null,
    meta: JobMeta,
  ): 'applied' | UnappliedOutcome => {
    const nodeId = generation.nodeId as string
    const gk = generatedKey(generation.dialogueId, nodeId)
    const reply = store.getState().replies[gk]
    const graph = useGraphStore.getState()
    const current = nodeContentOf(graph.nodes, nodeId)
    if (!reply || !current) return 'gone'
    const { source } = reply
    if (
      source.kind === 'continuation' &&
      resolveTargetIndex(graph.nodes, source.parentNodeId, source.choiceKey, source.outcome, nodeId) === undefined
    ) {
      return 'target'
    }
    const option = optionOf(receivedContent(nodeId, raw, takenChoiceKeys(reply, current)), generation, meta)
    const options = reply.options.map((existing, index) => (index === reply.shown ? { ...existing, ...current } : existing))
    let shown = options.length
    if (generation.replaceIndex !== null && generation.replaceIndex < options.length) shown = generation.replaceIndex
    else if (options.length >= MAX_REPLY_OPTIONS) return 'full'
    options[shown] = option
    graph.showNodeContent(nodeId, restorableContent(graph.nodes, option))
    useEditJournalStore.getState().recordVersion(
      generation.dialogueId,
      nodeId,
      {
        by: 'llm',
        kind: 'regeneree',
        model: option.model,
        ...authorInstruction(generation.instructions),
        ...intentionField(meta.intention),
        optionRank: shown + 1,
        optionCount: options.length,
        text: option.line,
      },
      { before: current.line },
    )
    store.setState((state) => {
      const next = withShownOption(state, gk, { ...reply, folded: false }, options, shown)
      // La consigne posée referme le champ ; une autre, tapée depuis pour l'essai suivant, reste.
      const posed = writtenInstruction(next.instructions[key]) === writtenInstruction(option.instructions)
      return {
        ...next,
        generations: omitKey(state.generations, key),
        instructions: posed ? omitKey(next.instructions, key) : next.instructions,
        arrivals: state.arrivals + 1,
      }
    })
    return 'applied'
  }

  /**
   * Variante ou Réessayer finis scène fermée, au retour : une option de plus. La réplique affichée
   * ne change pas et aucune option n'est remplacée, l'auteur n'a pas vu ce texte arriver.
   */
  const proposeWaitingOption = (
    nodes: readonly Node[],
    generation: WriteSlotGeneration,
  ): 'applied' | UnappliedOutcome => {
    const nodeId = generation.nodeId as string
    const { result } = generation
    const current = nodeContentOf(nodes, nodeId)
    if (!result || !current || !seedReply(nodes, generation.dialogueId, nodeId)) return 'gone'
    const gk = generatedKey(generation.dialogueId, nodeId)
    const reply = store.getState().replies[gk]
    if (reply.options.length >= MAX_REPLY_OPTIONS) return 'full'
    const content = receivedContent(nodeId, resultNodeOf(result.response), takenChoiceKeys(reply, current))
    const option = optionOf(content, generation, metaOfResult(result))
    patchReply(store, gk, { options: [...reply.options, option], folded: false })
    return 'applied'
  }

  return { seedReply, applyVariant, proposeWaitingOption }
}

export type ReplyOptionsModule = ReturnType<typeof createReplyOptions>

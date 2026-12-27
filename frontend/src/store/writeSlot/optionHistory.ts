/**
 * Options d'une réplique quand son texte change sans qu'une option ait été choisie : CTRL+Z, CTRL+Y,
 * renommage d'une mécanique, fusion, reprise du journal local, version restaurée, réouverture.
 *
 * Une règle pour tous : l'option affichée est celle dont la réplique porte le texte. Changer d'option
 * recopie le nœud dans celle qu'on quitte : affichée à tort, une option payée serait écrasée. Un texte
 * qu'aucune option ne connaît en devient donc une.
 *
 * L'étape d'annulation porte l'option affichée et les options masquées qu'elle a changées
 * (`StepReplyOptions`) ; ce module dit ce qu'elle garde et le remet.
 */
import type { Node } from 'reactflow'
import { isRetouchOf, MAX_REPLY_OPTIONS } from '../../utils/editJournalModel'
import { lineEditKeptText } from '../editJournal/lineFields'
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import { keepDisplacedOptions } from '../receivedTexts'
import type { HiddenChoicesChange, StepReplyOptions } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import { renameMechanicInDocument, type MechanicKind } from '../../utils/mechanicsOccurrences'
import { sameJson } from '../../utils/sameJson'
import { generatedKey, optionWithText, variantKey, type ReplyContent, type ReplyOption, type ReplyOptions } from './model'
import { patchGeneration, withShownOption, type SlotStore, type WriteSlotState } from './state'
import { nodeContentOf } from './targets'

export function createOptionHistory(store: SlotStore) {
  /** Une option se reconnaît à son texte reçu, le même objet tant qu'elle vit. */
  const shown = (): StepReplyOptions['shown'] =>
    new Map(
      Object.entries(store.getState().replies).map(([gk, reply]) => [gk, reply.options[reply.shown]?.received ?? null]),
    )

  /** L'option affichée redevient celle de l'étape, sauf si le texte rendu est celui d'une autre. */
  const follow = (recorded: StepReplyOptions['shown']): void => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    store.setState((state) => {
      let next: WriteSlotState = state
      for (const [gk, reply] of Object.entries(state.replies)) {
        const content = reply.dialogueId === dialogueId ? nodeContentOf(graph.nodes, reply.nodeId) : null
        if (!content) continue
        const isRecorded = ({ received }: ReplyOption) => recorded.has(gk) && received === recorded.get(gk)
        const hasText = ({ line }: ReplyOption) => line === content.line
        const isUnknown = (option: ReplyOption) => !hasText(option) && option.received?.line !== content.line
        let index = isRecorded(reply.options[reply.shown]) ? reply.shown : reply.options.findIndex(isRecorded)
        if (index < 0 || (isUnknown(reply.options[index]) && reply.options.some(hasText))) {
          index = optionWithText(reply, content.line)
        }
        if (index < 0 || index === reply.shown) continue
        next = { ...next, ...withShownOption(next, gk, reply, reply.options, index) }
      }
      return next
    })
  }

  /**
   * L'option affichée devient celle qui porte `line`, au besoin une nouvelle faite de `content`.
   * `options` : celles de la réplique, l'affichée avec ce que le nœud contenait avant.
   */
  const showText = (reply: ReplyOptions, options: ReplyOption[], content: ReplyContent, line: string): void => {
    const gk = generatedKey(reply.dialogueId, reply.nodeId)
    const known = optionWithText(reply, line)
    if (known === reply.shown) return
    if (known >= 0) {
      store.setState((state) => withShownOption(state, gk, reply, options, known))
      return
    }
    const arrived: ReplyOption = {
      ...content,
      instructions: '',
      costUsd: 0,
      durationMs: 0,
      callId: null,
      received: null,
      elsewhere: true,
    }
    const { shown } = reply
    const isSameHand = Boolean(options[shown].elsewhere)
    const index = isSameHand || options.length >= MAX_REPLY_OPTIONS ? shown : options.length
    const next = [...options]
    next[index] = arrived
    if (index === shown && !isSameHand) {
      keepDisplacedOptions(reply.dialogueId, [
        { nodeId: reply.nodeId, speaker: reply.source.speaker, option: options[shown] },
      ])
      // Un Réessayer en vol visait l'option partie, pas le texte qui prend sa place.
      const key = variantKey(reply.dialogueId, reply.nodeId)
      const generation = store.getState().generations[key]
      if (generation?.replaceIndex === shown) patchGeneration(store, key, generation.runId, { replaceIndex: null })
    }
    store.setState((state) => withShownOption(state, gk, reply, next, index))
  }

  /** Champ ouvert : l'auteur continue le texte que l'option porte déjà, ce n'en est pas un autre. */
  const lineOf = (reply: ReplyOptions, content: ReplyContent): string => lineEditKeptText(reply.nodeId) ?? content.line

  /** Répliques du dialogue ouvert qui ont des options. */
  const openReplies = (): { reply: ReplyOptions; content: ReplyContent }[] => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    return Object.values(store.getState().replies).flatMap((reply) => {
      const content = reply.dialogueId === dialogueId ? nodeContentOf(graph.nodes, reply.nodeId) : null
      return content ? [{ reply, content }] : []
    })
  }

  /** Une option réécrite depuis l'étape garde ses réponses. */
  const rewrite = (changes: readonly HiddenChoicesChange[]): void =>
    store.setState(({ replies }) => {
      const next = { ...replies }
      for (const { reply: gk, option: rank, before, after } of changes) {
        const reply = next[gk]
        if (!reply?.options[rank] || !sameJson(reply.options[rank].choices, after)) continue
        next[gk] = {
          ...reply,
          options: reply.options.map((option, index) => (index === rank ? { ...option, choices: before } : option)),
        }
      }
      return { replies: next }
    })

  return {
    shown,

    restore: (step: StepReplyOptions): void => {
      follow(step.shown)
      if (step.rewritten.length > 0) rewrite(step.rewritten)
    },

    /** Scène remplacée d'un bloc (fusion, reprise, version restaurée) : `before`, ses répliques d'avant. */
    followReplaced: (before: readonly Node[]): void => {
      for (const { reply, content } of openReplies()) {
        const left = nodeContentOf(before, reply.nodeId)
        if (left?.line === content.line) continue
        const options = left
          ? reply.options.map((option, rank) => (rank === reply.shown ? { ...option, ...left } : option))
          : reply.options
        showText(reply, options, content, content.line)
      }
    },

    /** Journal d'édition lu : la scène a pu changer sans les options qu'il rend, ou que la séance gardait. */
    followReopened: (): void => {
      const { entries } = useEditJournalStore.getState()
      for (const { reply, content } of openReplies()) {
        const line = lineOf(reply, content)
        const { options, shown } = reply
        // Journal d'avant le 2026-12-26 : l'option retouchée n'y a que son texte reçu, la retouche est une version.
        if (optionWithText(reply, line) < 0 && isRetouchOf(entries[reply.nodeId], options[shown], line)) continue
        showText(reply, options, content, line)
      }
    },

    /** Options venues d'un autre appareil par le journal seul : la scène d'ici montre encore son texte. */
    followReceived: (nodeIds: readonly string[]): void => {
      for (const { reply, content } of openReplies()) {
        if (nodeIds.includes(reply.nodeId)) showText(reply, reply.options, content, lineOf(reply, content))
      }
    },

    /**
     * Renomme une mécanique dans les options du dialogue ouvert. Sans cela, revenir à une option
     * remettrait l'ancien nom dans la réplique. Rend ce que l'étape du renommage doit porter.
     */
    renameMechanicInOptions: (kind: MechanicKind, source: string, target: string): HiddenChoicesChange[] => {
      const dialogueId = openDialogueId(useGraphStore.getState())
      const { replies } = store.getState()
      const next = { ...replies }
      const changes: HiddenChoicesChange[] = []
      for (const [gk, reply] of Object.entries(replies)) {
        if (reply.dialogueId !== dialogueId) continue
        const { document, count } = renameMechanicInDocument(
          { nodes: reply.options.map(({ choices }) => ({ choices })) },
          kind,
          source,
          target,
        )
        if (count === 0) continue
        const renamed = document.nodes as Pick<ReplyContent, 'choices'>[]
        next[gk] = {
          ...reply,
          options: reply.options.map((option, rank) => {
            const { choices } = renamed[rank]
            if (sameJson(option.choices, choices)) return option
            changes.push({ reply: gk, option: rank, before: option.choices, after: choices })
            return { ...option, choices }
          }),
        }
      }
      if (changes.length > 0) store.setState({ replies: next })
      return changes
    },
  }
}

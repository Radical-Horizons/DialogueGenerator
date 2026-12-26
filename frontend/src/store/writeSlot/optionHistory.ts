/**
 * Options d'une réplique face à CTRL+Z, CTRL+Y, au renommage d'une mécanique et à une version
 * restaurée. L'étape d'annulation porte l'option affichée et les options masquées qu'elle a changées
 * (`StepReplyOptions`) ; ce module dit ce qu'elle garde et le remet.
 */
import { useGraphStore } from '../graphStore'
import type { HiddenChoicesChange, StepReplyOptions } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import { renameMechanicInDocument, type MechanicKind } from '../../utils/mechanicsOccurrences'
import { sameJson } from '../../utils/sameJson'
import type { ReplyContent } from './model'
import { withShownOption, type SlotStore, type WriteSlotState } from './state'
import { nodeContentOf } from './targets'

export function createOptionHistory(store: SlotStore) {
  /** Une option se reconnaît à son texte reçu, le même objet tant qu'elle vit. */
  const shown = (): StepReplyOptions['shown'] =>
    new Map(
      Object.entries(store.getState().replies).map(([gk, reply]) => [gk, reply.options[reply.shown]?.received ?? null]),
    )

  /** L'option affichée redevient celle de l'étape, sinon celle dont la réplique porte le texte. */
  const follow = (recorded: StepReplyOptions['shown']): void => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    store.setState((state) => {
      let next: WriteSlotState = state
      for (const [gk, reply] of Object.entries(state.replies)) {
        const content = reply.dialogueId === dialogueId ? nodeContentOf(graph.nodes, reply.nodeId) : null
        if (!content) continue
        let index = recorded.has(gk)
          ? reply.options.findIndex((option) => (option.received ?? null) === recorded.get(gk))
          : -1
        if (index < 0 && reply.options[reply.shown]?.line !== content.line) {
          index = reply.options.findIndex((option) => option.line === content.line)
        }
        if (index < 0 || index === reply.shown) continue
        next = { ...next, ...withShownOption(next, gk, reply, reply.options, index) }
      }
      return next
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

    /** Version restaurée (10.5) : aucune étape ne correspond, seul le texte de la réplique compte. */
    followShownTexts: (): void => follow(new Map()),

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

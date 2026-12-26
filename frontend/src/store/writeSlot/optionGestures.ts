/**
 * Gestes de l'auteur sur les options d'une réplique : variante, Réessayer, Régénérer, changer
 * d'option, garder, retirer. L'option affichée est le contenu du nœud ; les autres sont des
 * instantanés hors du document. Changer d'option recopie d'abord le nœud dans l'option quittée
 * (retouches et liens gardés), puis écrit l'autre sans étape d'annulation.
 */
import { postOptionKept } from '../../api/llmUsage'
import { MAX_REPLY_OPTIONS } from '../../utils/editJournalModel'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../utils/sceneSheet'
import { useDetachWarningStore } from '../detachWarningStore'
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import type { GraphState } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import type { Jobs } from './jobs'
import {
  ACTIVE_STATUSES,
  authorInstruction,
  generatedKey,
  intentionField,
  OPENING_DEFAULT_INSTRUCTION,
  variantKey,
  writtenInstruction,
  type RedoOptions,
  type ReplyOption,
  type ReplyOptions,
} from './model'
import type { ReplyOptionsModule } from './replyOptions'
import { dropKey, patchReply, withShownOption, type SlotStore, type WriteSlotActions } from './state'
import { lastInstructionsOf, linkedContinuations, nodeContentOf, restorableContent, sourceOfNode } from './targets'

/** Réplique du dialogue ouvert, et ses options avec le nœud recopié dans celle qui est affichée. */
interface OpenedReply {
  graph: GraphState
  gk: string
  reply: ReplyOptions
  options: ReplyOption[]
}

export function createOptionGestures(store: SlotStore, received: ReplyOptionsModule, jobs: Pick<Jobs, 'launch' | 'discard'>) {
  const openReply = (nodeId: string): OpenedReply | null => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId) return null
    const gk = generatedKey(dialogueId, nodeId)
    const reply = store.getState().replies[gk]
    const current = nodeContentOf(graph.nodes, nodeId)
    if (!reply || !current) return null
    const options = reply.options.map((option, index) => (index === reply.shown ? { ...option, ...current } : option))
    return { graph, gk, reply, options }
  }

  /** Option affichée remplacée par `index` dans le nœud. */
  const showIndex = ({ graph, gk, reply, options }: OpenedReply, index: number): void => {
    const option = options[index]
    graph.showNodeContent(reply.nodeId, restorableContent(graph.nodes, option))
    if (!option.seed) {
      useEditJournalStore.getState().followShownOption(reply.dialogueId, reply.nodeId, {
        rank: index + 1,
        count: options.length,
        text: option.line,
        kind: index === 0 ? 'generee' : 'regeneree',
        ...(option.model ? { model: option.model } : {}),
        ...authorInstruction(option.instructions),
        ...intentionField(option.intention),
      })
    }
    store.setState((state) => withShownOption(state, gk, reply, options, index))
  }

  /** Variante (ajoutée) ou Réessayer (à la place de l'option `replaceIndex`). */
  const startVariant = async (nodeId: string, replaceIndex: number | null, options: RedoOptions): Promise<boolean> => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || !graph.nodes.some((node) => node.id === nodeId)) return false
    const gk = generatedKey(dialogueId, nodeId)
    const vk = variantKey(dialogueId, nodeId)
    const { replies, instructions } = store.getState()
    const reply = replies[gk]
    if (!reply) return false
    if (replaceIndex === null && reply.options.length >= MAX_REPLY_OPTIONS) return false
    const { source } = reply
    const shown = reply.options[reply.shown]
    const written = (options.instructions ?? instructions[vk] ?? shown?.instructions ?? '').trim()
    if (reply.folded) patchReply(store, gk, { folded: false })
    return jobs.launch(
      vk,
      {
        kind: 'variant',
        opening: source.kind === 'opening',
        choiceKey: source.kind === 'continuation' ? source.choiceKey : null,
        nodeId,
        replaceIndex,
        dialogueId,
        target:
          source.kind === 'continuation'
            ? { parentNodeId: source.parentNodeId, choiceIndex: null, outcome: source.outcome, speaker: source.speaker }
            : { parentNodeId: '', choiceIndex: null, outcome: null, speaker: source.speaker },
        instructions: written || (source.kind === 'opening' ? OPENING_DEFAULT_INSTRUCTION : GRAPH_DEFAULT_REPLY_INSTRUCTION),
      },
      options.expectedTokens ?? null,
    )
  }

  /**
   * Question à poser avant de détacher les suites de la réplique ; `null` si aucune n'est reliée,
   * ou si la génération serait refusée de toute façon.
   */
  const detachQuestion = (nodeId: string, replaces: boolean): Promise<boolean> | null => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    const { reachedBudget, generations, replies } = store.getState()
    if (!dialogueId || reachedBudget) return null
    const running = generations[variantKey(dialogueId, nodeId)]
    if (running && ACTIVE_STATUSES.has(running.status)) return null
    const reply = replies[generatedKey(dialogueId, nodeId)]
    if (reply ? !replaces && reply.options.length >= MAX_REPLY_OPTIONS : !sourceOfNode(graph.nodes, nodeId)) return null
    const { count, reversible } = linkedContinuations(graph.nodes, nodeId)
    if (count === 0) return null
    return useDetachWarningStore
      .getState()
      .ask({ count, reversible: reversible && !replaces })
      .then((accepted) => accepted && openDialogueId(useGraphStore.getState()) === dialogueId)
  }

  /** Retire du graphe une réplique À VALIDER ; un refus du serveur la laisse en place. */
  const rejectNode = async (nodeId: string): Promise<void> => {
    try {
      await useGraphStore.getState().rejectNode(nodeId)
    } catch (error) {
      console.error('Réplique non retirée :', error)
    }
  }

  /** Clés de cette réplique dans le dialogue ouvert. */
  const keysOf = (nodeId: string): { gk: string; vk: string } | null => {
    const dialogueId = openDialogueId(useGraphStore.getState())
    return dialogueId ? { gk: generatedKey(dialogueId, nodeId), vk: variantKey(dialogueId, nodeId) } : null
  }

  const setFolded = (nodeId: string, folded: boolean): void => {
    const keys = keysOf(nodeId)
    if (keys) patchReply(store, keys.gk, { folded })
  }

  const forgetReply = (nodeId: string): void => {
    const keys = keysOf(nodeId)
    if (!keys) return
    dropKey(store, 'instructions', keys.vk)
    dropKey(store, 'replies', keys.gk)
    dropKey(store, 'generated', keys.gk)
  }

  const gestures = {
    openRedoInstructions: (nodeId) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId) return
      const { replies, setInstructions } = store.getState()
      const reply = replies[generatedKey(dialogueId, nodeId)]
      const kept = reply ? reply.options[reply.shown]?.instructions : lastInstructionsOf(graph.nodes, nodeId)
      setInstructions(variantKey(dialogueId, nodeId), writtenInstruction(kept))
    },

    closeRedoInstructions: (nodeId) => {
      const keys = keysOf(nodeId)
      if (keys) dropKey(store, 'instructions', keys.vk)
    },

    showOption: (nodeId, index) => {
      const opened = openReply(nodeId)
      if (!opened || index === opened.reply.shown || index < 0 || index >= opened.options.length) return
      showIndex(opened, index)
    },

    variant: async (nodeId, options = {}) => {
      const question = detachQuestion(nodeId, false)
      if (question && !(await question)) return false
      return startVariant(nodeId, null, options)
    },

    retryOption: async (nodeId, options = {}) => {
      const question = detachQuestion(nodeId, true)
      if (question && !(await question)) return false
      const keys = keysOf(nodeId)
      const reply = keys ? store.getState().replies[keys.gk] : undefined
      return reply ? startVariant(nodeId, reply.shown, options) : false
    },

    regenerate: async (nodeId, options = {}) => {
      const question = detachQuestion(nodeId, false)
      if (question && !(await question)) return false
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      if (!dialogueId) return false
      const gk = generatedKey(dialogueId, nodeId)
      const created = !store.getState().replies[gk]
      if (!received.seedReply(graph.nodes, dialogueId, nodeId)) return false
      const started = await startVariant(nodeId, null, options)
      if (!started && created) dropKey(store, 'replies', gk)
      return started
    },

    keepOption: async (nodeId) => {
      const graph = useGraphStore.getState()
      const dialogueId = openDialogueId(graph)
      const gk = dialogueId ? generatedKey(dialogueId, nodeId) : null
      const reply = gk ? store.getState().replies[gk] : undefined
      const kept = reply?.options[reply.shown]
      try {
        await graph.acceptNode(nodeId)
      } catch (error) {
        // Validation refusée : les options restent, l'auteur peut réessayer.
        console.error('Réplique non validée :', error)
        return
      }
      if (!dialogueId || !gk) return
      const vk = variantKey(dialogueId, nodeId)
      jobs.discard(vk)
      dropKey(store, 'instructions', vk)
      dropKey(store, 'replies', gk)
      if (!reply || !kept?.callId) return
      try {
        await postOptionKept(kept.callId, {
          dialogue_id: dialogueId,
          node_id: nodeId,
          option_rank: reply.shown + 1,
          option_count: reply.options.length,
        })
        // Au suivi d'usage, l'option n'écrit la réplique qu'à partir d'ici.
        store.setState((state) => ({ arrivals: state.arrivals + 1 }))
      } catch (error) {
        // Le suivi d'usage ne doit jamais gêner l'auteur : la réplique est validée.
        console.warn('Option gardée non inscrite au suivi d’usage :', error)
      }
    },

    rejectOption: async (nodeId) => {
      const opened = openReply(nodeId)
      const keys = keysOf(nodeId)
      if (opened && keys && opened.options.length > 1) {
        const removed = opened.reply.shown
        const options = opened.options.filter((_, index) => index !== removed)
        showIndex({ ...opened, options }, Math.min(removed, options.length - 1))
        // Réessayer en cours : sa cible suit le retrait (retirée → ajout, après → un rang plus tôt).
        store.setState((state) => {
          const generation = state.generations[keys.vk]
          if (!generation || generation.replaceIndex === null || generation.replaceIndex < removed) return state
          const replaceIndex = generation.replaceIndex === removed ? null : generation.replaceIndex - 1
          return { generations: { ...state.generations, [keys.vk]: { ...generation, replaceIndex } } }
        })
        return
      }
      const node = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
      const pending = node?.data?.status === 'pending'
      if (keys) {
        jobs.discard(keys.vk)
        dropKey(store, 'instructions', keys.vk)
        dropKey(store, 'replies', keys.gk)
        // Réplique déjà validée : elle reste ; seule la teinte posée par une variante s'en va.
        if (pending || !opened?.options[opened.reply.shown]?.seed) dropKey(store, 'generated', keys.gk)
      }
      if (pending) await rejectNode(nodeId)
    },

    rejectReply: async (nodeId) => {
      const keys = keysOf(nodeId)
      await rejectNode(nodeId)
      // Refus du serveur : rien n'est retiré, options et variante restent.
      if (useGraphStore.getState().nodes.some((n) => n.id === nodeId)) return false
      if (keys) {
        jobs.discard(keys.vk)
        forgetReply(nodeId)
      }
      return true
    },

    fold: (nodeId) => setFolded(nodeId, true),
    unfold: (nodeId) => setFolded(nodeId, false),
    forgetReply,
  } satisfies Partial<WriteSlotActions>

  return { gestures, startVariant }
}

export type OptionGestures = ReturnType<typeof createOptionGestures>

/**
 * Gestes de l'auteur sur les options d'une réplique : variante, Réessayer, Régénérer, changer
 * d'option, garder, rejeter. Une réplique rejetée garde ses options ici : « Annuler » et CTRL+Z la
 * rendent entière. L'option affichée est le contenu du nœud ; les autres sont des
 * instantanés hors du document. Changer d'option recopie d'abord le nœud dans l'option quittée
 * (retouches et liens gardés), puis écrit l'autre sans étape d'annulation.
 */
import { showCancelToast } from '../../hooks/useNodeRemovalToast'
import { postOptionKept } from '../../api/llmUsage'
import { MAX_REPLY_OPTIONS } from '../../utils/editJournalModel'
import { GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../utils/sceneSheet'
import { announce } from '../announcerStore'
import { toastManager } from '../toastStore'
import { useDetachWarningStore } from '../detachWarningStore'
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import { keepDisplacedOptions } from '../receivedTexts'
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
import { dropKey, patchGeneration, patchReply, withShownOption, type SlotStore, type WriteSlotActions } from './state'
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

  const announceOption = (index: number, count: number): void => announce(`Option ${index + 1} sur ${count}`, 'generation')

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

  /** Clés de cette réplique dans le dialogue ouvert. */
  const keysOf = (nodeId: string): { gk: string; vk: string } | null => {
    const dialogueId = openDialogueId(useGraphStore.getState())
    return dialogueId ? { gk: generatedKey(dialogueId, nodeId), vk: variantKey(dialogueId, nodeId) } : null
  }

  const setFolded = (nodeId: string, folded: boolean): void => {
    const keys = keysOf(nodeId)
    if (keys) patchReply(store, keys.gk, { folded })
  }

  /** La réplique rendue prend le focus, comme une réplique reçue. */
  const markRestored = (key: string): void => store.setState({ arrivedReply: { key, at: Date.now() } })

  /**
   * « Annuler » : l'option rejetée revient à son rang, affichée. Les autres ont pu changer depuis ; sans
   * place où revenir (réplique gardée, retirée, autre scène ouverte), son texte payé va aux sans place.
   */
  const restoreOption = (rejected: ReplyOptions, option: ReplyOption, rank: number, retryRunId: number | null): void => {
    const gk = generatedKey(rejected.dialogueId, rejected.nodeId)
    const opened = openReply(rejected.nodeId)
    if (opened?.gk !== gk || opened.options.length >= MAX_REPLY_OPTIONS) {
      const displaced = { nodeId: rejected.nodeId, speaker: rejected.source.speaker, option }
      keepDisplacedOptions(rejected.dialogueId, [displaced], opened?.gk === gk ? 'full' : 'closed')
      toastManager.show('Option gardée dans les textes sans place de sa scène', 'info', undefined, undefined, {
        placement: 'scene',
      })
      return
    }
    const { reply } = opened
    const options = [...opened.options]
    options.splice(rank, 0, option)
    showIndex({ ...opened, options }, rank)
    announceOption(rank, options.length)
    markRestored(gk)
    // Un Réessayer encore en cours retrouve l'option qu'il remplace.
    const vk = variantKey(reply.dialogueId, reply.nodeId)
    const generation = store.getState().generations[vk]
    if (!generation) return
    const { runId, replaceIndex } = generation
    if (replaceIndex === null ? runId === retryRunId : replaceIndex >= rank) {
      patchGeneration(store, vk, runId, { replaceIndex: replaceIndex === null ? rank : replaceIndex + 1 })
    }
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
      announceOption(index, opened.options.length)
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
        // Enregistrement en échec : les options restent, l'auteur peut réessayer.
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
        const next = Math.min(removed, options.length - 1)
        showIndex({ ...opened, options }, next)
        announceOption(next, options.length)
        // Réessayer en cours : sa cible suit le retrait (retirée → ajout, après → un rang plus tôt).
        const retry = store.getState().generations[keys.vk]
        const replaced = retry?.replaceIndex ?? null
        if (retry && replaced !== null && replaced >= removed) {
          patchGeneration(store, keys.vk, retry.runId, { replaceIndex: replaced === removed ? null : replaced - 1 })
        }
        const retryRunId = replaced === removed ? retry.runId : null
        showCancelToast('Option rejetée', () => restoreOption(opened.reply, opened.options[removed], removed, retryRunId))
        return
      }
      const graph = useGraphStore.getState()
      const pending = graph.nodes.find((n) => n.id === nodeId)?.data?.status === 'pending'
      if (keys) {
        jobs.discard(keys.vk)
        dropKey(store, 'instructions', keys.vk)
      }
      if (pending) return graph.rejectNode(nodeId, () => keys && markRestored(keys.gk))
      if (!keys) return
      dropKey(store, 'replies', keys.gk)
      // Réplique déjà validée : elle reste ; seule la teinte posée par une variante s'en va.
      if (!opened?.options[opened.reply.shown]?.seed) dropKey(store, 'generated', keys.gk)
    },

    rejectReply: async (nodeId) => {
      const keys = keysOf(nodeId)
      if (keys) {
        jobs.discard(keys.vk)
        dropKey(store, 'instructions', keys.vk)
      }
      await useGraphStore.getState().rejectNode(nodeId)
    },

    fold: (nodeId) => setFolded(nodeId, true),
    unfold: (nodeId) => setFolded(nodeId, false),
    forgetReply,
  } satisfies Partial<WriteSlotActions>

  return { gestures, startVariant }
}

export type OptionGestures = ReturnType<typeof createOptionGestures>

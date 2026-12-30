/**
 * Pose d'un texte payé : le résultat d'un job, celui d'un lot, ou le texte qui attend dans son
 * emplacement. Aucun chemin n'en perd un : ce qui ne peut pas se poser attend (scène fermée) ou part
 * aux textes sans place (réponse disparue ou reliée ailleurs, `receivedTexts.ts`).
 */
import type { GenerateNodeResponse } from '../../types/graph'
import { gddNoteOf } from '../../utils/gddContextNote'
import { OPENING_NODE_ID } from '../../utils/scriptPath'
import { useEditJournalStore } from '../editJournalStore'
import { useGraphStore } from '../graphStore'
import { useGraphViewStore } from '../graphViewStore'
import { useReceivedTextsStore, type UnplacedReason } from '../receivedTexts'
import type { GraphState } from '../types/graphState'
import {
  captureDialogueOrigin,
  isGraphLeft,
  isOriginStillOpen,
  openDialogueId,
  type DialogueOrigin,
} from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { savePendingEdits } from '../utils/versionOrigin'
import { writeContinuation, writeOpening } from './documentWrites'
import {
  authorInstruction,
  generatedKey,
  hasDraftText,
  holdsText,
  intentionField,
  intentionForNode,
  isFinished,
  lostStream,
  metaOfResult,
  provenanceForOption,
  receivedContent,
  resultNodeOf,
  writeSlotKey,
  type GeneratedProvenance,
  type FinishedGeneration,
  type JobMeta,
  type LotArrival,
  type LotArrivalOutcome,
  type ReplySource,
  type WriteSlotGeneration,
  type WriteSlotTarget,
} from './model'
import { optionOf, type ReplyOptionsModule, type UnappliedOutcome } from './replyOptions'
import type { SlotRuntime } from './runtime'
import { dropKey, generationOf, isGraphSlot, omitKey, patchGeneration, type SlotStore } from './state'
import { nodeContentOf, resolveTargetIndex, slotChildPosition, toWriteTarget } from './targets'

/** Ce qu'il reste à savoir d'une génération une fois sa réplique créée. */
type CreatedReply = Pick<
  WriteSlotGeneration,
  'kind' | 'opening' | 'dialogueId' | 'target' | 'instructions' | 'choiceKey' | 'model'
>

interface Placed {
  /** `closed` : la scène n'est pas là, ou pas à écrire, pour recevoir ce texte : il attend dans son emplacement. */
  outcome: 'applied' | 'closed' | UnplacedReason
  nodeId: string | null
}

const WAITING: Placed = { outcome: 'closed', nodeId: null }
const refused = (outcome: UnappliedOutcome): Placed => ({ outcome, nodeId: null })

/** Ce qu'on pose dans le graphe ouvert sera-t-il enregistré ? Sinon le texte attend qu'il puisse l'être. */
const canReceive = (graph: GraphState): boolean => !isGraphLeft(graph) && !isSceneReadOnly(graph)

/** La scène de ce texte est ouverte, et ce qu'on y pose sera enregistré. */
const isSceneOpen = (graph: GraphState, dialogueId: string): boolean =>
  canReceive(graph) && openDialogueId(graph) === dialogueId

const hasOpening = ({ nodes }: GraphState): boolean => nodes.some((node) => node.id === OPENING_NODE_ID)

/** Rang actuel de la réponse visée ; `undefined` : partie, ou reliée ailleurs. */
const targetIndexOf = ({ nodes }: GraphState, { target, choiceKey }: WriteSlotGeneration): number | null | undefined =>
  resolveTargetIndex(nodes, target.parentNodeId, choiceKey, target.outcome)

const writeReceived = (
  graph: GraphState,
  parentNodeId: string,
  response: GenerateNodeResponse,
  choiceIndex: number | null,
  origin: DialogueOrigin | null,
) =>
  graph.applyGenerateNodeResponse(parentNodeId, response, {
    // La consigne n'entre jamais dans le document (pas de `lastGenerationInstructions`).
    instructions: '',
    generate_all_choices: false,
    target_choice_index: choiceIndex,
    ...(origin ? { _origin: origin } : {}),
  })

export function createPlacement(store: SlotStore, runtime: SlotRuntime, options: ReplyOptionsModule) {
  /**
   * Réplique créée par l'emplacement (suite ou ouverture) : sa première option, la teinte de son
   * texte reçu ; consigne effacée, emplacement du Graphe refermé.
   */
  const settleCreated = (key: string, created: CreatedReply, nodeId: string | null, meta: JobMeta): void => {
    // Ouvert dans le Graphe : la vue suit la carte posée à droite (l'ouverture : la première carte).
    if (nodeId && (created.kind === 'opening' || isGraphSlot(store.getState().graphSlot, key))) {
      useGraphViewStore.getState().focusNode(nodeId)
    }
    const { dialogueId, target } = created
    const content = nodeId ? nodeContentOf(useGraphStore.getState().nodes, nodeId) : null
    const option = content ? optionOf(content, created, meta) : null
    if (option && nodeId) {
      useEditJournalStore.getState().recordVersion(dialogueId, nodeId, {
        by: 'llm',
        kind: 'generee',
        model: option.model,
        ...authorInstruction(created.instructions),
        ...intentionField(meta.intention),
        optionRank: 1,
        optionCount: 1,
        text: option.line,
      })
    }
    store.setState((state) => {
      const freed = {
        generations: omitKey(state.generations, key),
        instructions: omitKey(state.instructions, key),
        graphSlot: isGraphSlot(state.graphSlot, key) ? null : state.graphSlot,
      }
      if (!option || !nodeId) return freed
      const gk = generatedKey(dialogueId, nodeId)
      const source: ReplySource = created.opening
        ? { kind: 'opening', speaker: target.speaker }
        : {
            kind: 'continuation',
            parentNodeId: target.parentNodeId,
            choiceKey: created.choiceKey,
            outcome: target.outcome,
            speaker: target.speaker,
          }
      return {
        ...freed,
        arrivals: state.arrivals + 1,
        generated: { ...state.generated, [gk]: provenanceForOption(option) as GeneratedProvenance },
        replies: {
          ...state.replies,
          [gk]: { dialogueId, nodeId, source, options: [option], shown: 0, folded: false },
        },
      }
    })
  }

  /** Texte payé qu'on ne peut pas poser : gardé hors de la scène, l'emplacement redevient libre. */
  const unplace = (key: string, generation: WriteSlotGeneration, reason: UnplacedReason): void => {
    const { dialogueId, draft, result } = generation
    if (hasDraftText(draft)) {
      useReceivedTextsStore.getState().keep({
        id: result?.callId ?? `${dialogueId}|${generation.jobId ?? generation.startedAt}`,
        dialogueId,
        reason,
        speaker: generation.target.speaker,
        title: draft.title,
        line: draft.line,
        choices: draft.choices.filter((text) => text.trim()),
        costUsd: result?.costUsd ?? generation.costEngagedUsd,
      })
    }
    store.setState((state) => ({
      generations: omitKey(state.generations, key),
      arrivals: state.arrivals + 1,
      graphSlot: isGraphSlot(state.graphSlot, key) ? null : state.graphSlot,
    }))
  }

  /**
   * Textes en attente du dialogue ouvert, face à la scène actuelle : une variante devient une
   * option, une suite suit sa réponse déplacée, un texte dont la cible a disparu va aux sans place.
   */
  const settleWaiting = (): void => {
    const graph = useGraphStore.getState()
    const dialogueId = openDialogueId(graph)
    if (!dialogueId || !canReceive(graph)) return
    const waiting = Object.entries(store.getState().generations).filter(
      ([key, generation]) =>
        generation.dialogueId === dialogueId &&
        holdsText(generation) &&
        !lostStream(generation) &&
        !runtime.placing.has(key),
    )
    const moves: { key: string; movedKey: string; moved: WriteSlotGeneration }[] = []
    for (const [key, generation] of waiting) {
      if (generation.kind === 'variant') {
        // Texte partiel : il reste à « Garder ce qui est écrit », tant que la réplique est là.
        if (generation.status !== 'ready') {
          if (!nodeContentOf(graph.nodes, generation.nodeId as string)) unplace(key, generation, 'gone')
          continue
        }
        const outcome = options.proposeWaitingOption(graph.nodes, generation)
        if (outcome === 'applied') {
          dropKey(store, 'generations', key)
          store.setState((state) => ({ arrivals: state.arrivals + 1 }))
        } else unplace(key, generation, outcome)
        continue
      }
      if (generation.kind === 'opening') {
        if (hasOpening(graph)) unplace(key, generation, 'target')
        continue
      }
      const index = targetIndexOf(graph, generation)
      if (index === undefined) {
        unplace(key, generation, 'target')
        continue
      }
      if (index === generation.target.choiceIndex) continue
      const moved = { ...generation, target: { ...generation.target, choiceIndex: index } }
      moves.push({ key, movedKey: writeSlotKey(dialogueId, moved.target), moved })
    }
    if (moves.length === 0) return
    // D'un bloc : deux textes qui échangent ou décalent leurs rangs ne se bloquent pas l'un l'autre.
    store.setState((state) => {
      const generations = { ...state.generations }
      for (const { key } of moves) delete generations[key]
      for (const { key, movedKey, moved } of moves) {
        if (generations[movedKey]) generations[key] = state.generations[key]
        else generations[movedKey] = moved
      }
      return { generations }
    })
  }

  const placeOpening = (key: string, generation: WriteSlotGeneration, raw: Record<string, unknown> | null, meta: JobMeta): Placed => {
    const speaker = typeof raw?.speaker === 'string' && raw.speaker.trim() ? raw.speaker : generation.target.speaker
    writeOpening(speaker, { ...receivedContent(OPENING_NODE_ID, raw), ...gddNoteOf(meta), status: 'pending' })
    settleCreated(key, generation, OPENING_NODE_ID, meta)
    return { outcome: 'applied', nodeId: OPENING_NODE_ID }
  }

  const placeVariant = (key: string, generation: WriteSlotGeneration, raw: Record<string, unknown> | null, meta: JobMeta): Placed => ({
    outcome: options.applyVariant(key, generation, raw, meta),
    nodeId: generation.nodeId,
  })

  /** Pose le résultat d'un job selon son genre. `origin` : la scène d'où il est parti, qui a pu être rechargée. */
  const placeResult = async (
    key: string,
    generation: FinishedGeneration,
    origin: DialogueOrigin | null,
  ): Promise<Placed> => {
    const { response } = generation.result
    const meta = metaOfResult(generation.result)
    const group = runtime.groups.get(generation.runId)
    let graph = useGraphStore.getState()
    if (group && !group.kept && isSceneOpen(graph, generation.dialogueId) && targetIndexOf(graph, generation) !== undefined) {
      // Les issues arrivées ensemble attendent le même enregistrement ; la première posée marque.
      group.saving ??= savePendingEdits().finally(() => {
        group.saving = null
      })
      await group.saving
      graph = useGraphStore.getState()
    }
    if (!isSceneOpen(graph, generation.dialogueId)) return WAITING
    if (generation.kind === 'variant') return placeVariant(key, generation, resultNodeOf(response), meta)
    if (origin && !isOriginStillOpen(origin, graph)) return WAITING
    if (generation.kind === 'opening') {
      return hasOpening(graph) ? refused('target') : placeOpening(key, generation, resultNodeOf(response), meta)
    }
    const index = targetIndexOf(graph, generation)
    runtime.groups.delete(generation.runId)
    if (index === undefined) return refused('target')
    if (group && !group.kept) {
      group.kept = true
      graph.markVersionOrigin('lot')
    }
    const { nodeId } = await writeReceived(graph, generation.target.parentNodeId, response, index, origin)
    settleCreated(key, generation, nodeId, meta)
    return { outcome: 'applied', nodeId }
  }

  /** Pose le texte partiel d'un job arrêté : une réplique reliée comme « taper ». */
  const placeDraft = (key: string, generation: WriteSlotGeneration): Placed => {
    const { draft, target } = generation
    if (!hasDraftText(draft)) return WAITING
    const graph = useGraphStore.getState()
    const node = {
      title: draft.title,
      line: draft.line,
      choices: draft.choices.filter((text) => text.trim()).map((text) => ({ text })),
    }
    const meta: JobMeta = {
      durationMs: Date.now() - generation.startedAt,
      costUsd: generation.costEngagedUsd,
      callId: null,
    }
    if (generation.kind === 'variant') return placeVariant(key, generation, node, meta)
    if (generation.kind === 'opening') return hasOpening(graph) ? refused('target') : placeOpening(key, generation, node, meta)
    const choiceIndex = targetIndexOf(graph, generation)
    if (choiceIndex === undefined) return refused('target')
    const current = { ...target, choiceIndex }
    const nodeId = writeContinuation(toWriteTarget(current), {
      position: slotChildPosition(graph, current),
      data: (id) => ({ ...receivedContent(id, node), status: 'pending' }),
    })
    if (!nodeId) return WAITING
    settleCreated(key, generation, nodeId, meta)
    return { outcome: 'applied', nodeId }
  }

  /** Demandée depuis son emplacement ou ses options (jamais par un lot) : la réplique peut prendre le focus. */
  const markArrived = ({ dialogueId }: WriteSlotGeneration, nodeId: string | null): void => {
    if (nodeId) store.setState({ arrivedReply: { key: generatedKey(dialogueId, nodeId), at: Date.now() } })
  }

  /** Un texte que sa pose fait échouer va aux sans place, il ne disparaît pas avec l'erreur. */
  const notPlaced = (error: unknown): Placed => {
    console.error('Résultat de la génération non posé :', error)
    return { outcome: 'request', nodeId: null }
  }

  /** Fin d'un job : posé, sans place, ou en attente si sa scène est fermée ou rechargée. */
  const receiveResult = async (key: string, finished: FinishedGeneration, origin: DialogueOrigin): Promise<void> => {
    const { runId, draft, result } = finished
    const { outcome, nodeId } = await placeResult(key, finished, origin).catch(notPlaced)
    if (outcome === 'applied') markArrived(finished, nodeId)
    // Posé, ou retiré par l'auteur pendant la pose.
    if (outcome === 'applied' || !generationOf(store, key, runId)) return
    if (outcome !== 'closed') return unplace(key, finished, outcome)
    patchGeneration(store, key, runId, { status: 'ready', draft, result, costEngagedUsd: result.costUsd })
    // Même dialogue rouvert entre-temps : sa cible a pu disparaître.
    settleWaiting()
  }

  /** « Garder ce qui est écrit », job arrêté ou fini : la réplique posée, `null` si le texte attend encore. */
  const keepWaiting = async (key: string): Promise<string | null> => {
    const generation = store.getState().generations[key]
    if (!generation || !isSceneOpen(useGraphStore.getState(), generation.dialogueId)) return null
    let placed: Placed
    runtime.placing.add(key)
    try {
      placed = isFinished(generation) ? await placeResult(key, generation, null) : placeDraft(key, generation)
    } catch (error) {
      placed = notPlaced(error)
    } finally {
      runtime.placing.delete(key)
    }
    if (placed.outcome === 'applied') {
      markArrived(generation, placed.nodeId)
      return placed.nodeId
    }
    if (placed.outcome !== 'closed') unplace(key, generation, placed.outcome)
    return null
  }

  const applyLotArrival = async (arrival: LotArrival): Promise<LotArrivalOutcome> => {
    const { dialogueId, parentNodeId, choiceKey, outcome, response } = arrival
    const node = response.node as { id?: unknown; speaker?: unknown } | undefined
    const arrivedId = typeof node?.id === 'string' ? node.id : null
    const place = (scene: GraphState): number | Exclude<LotArrivalOutcome, 'applied'> => {
      if (!isSceneOpen(scene, dialogueId)) return 'closed'
      if (!arrivedId) return 'target'
      if (scene.nodes.some((candidate) => candidate.id === arrivedId)) return 'exists'
      return resolveTargetIndex(scene.nodes, parentNodeId, choiceKey, outcome) ?? 'target'
    }
    let graph = useGraphStore.getState()
    let index = place(graph)
    if (typeof index === 'number' && arrival.onFirstPose) {
      await savePendingEdits()
      // La scène a pu changer pendant l'enregistrement.
      graph = useGraphStore.getState()
      index = place(graph)
    }
    if (typeof index !== 'number') return index
    const origin = captureDialogueOrigin(graph)
    if (arrival.onFirstPose) {
      graph.markVersionOrigin('lot')
      arrival.onFirstPose()
    }
    const { nodeId } = await writeReceived(graph, parentNodeId, response, index, origin)
    const target: WriteSlotTarget = {
      parentNodeId,
      choiceIndex: index,
      outcome,
      speaker: typeof node?.speaker === 'string' ? node.speaker : '',
    }
    settleCreated(
      writeSlotKey(dialogueId, target),
      { kind: 'continuation', opening: false, dialogueId, target, instructions: '', choiceKey, model: arrival.model ?? undefined },
      nodeId,
      {
        durationMs: 0,
        costUsd: arrival.costUsd,
        callId: arrival.callId,
        ...intentionField(intentionForNode(response, arrivedId)),
      },
    )
    return 'applied'
  }

  return { settleWaiting, receiveResult, keepWaiting, applyLotArrival }
}

export type Placement = ReturnType<typeof createPlacement>

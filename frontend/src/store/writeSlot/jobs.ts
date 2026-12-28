/**
 * Jobs de génération : départ, suivi du flux, arrêt, reprise après un rechargement. Un seul job par
 * emplacement : l'état est posé avant tout `await`, un second CTRL+↵ bute dessus. Un texte arrivé
 * passe à `placement.ts`.
 */
import {
  cancelGenerateNodeJob,
  createGenerateNodeJob,
  createOpeningJob,
  EMPTY_GENERATION_DRAFT,
  readGenerationDraft,
  type GenerateNodeJob,
  type GenerationDraft,
} from '../../api/graphGenerationJobs'
import { getBudget } from '../../api/costs'
import { getErrorMessage } from '../../types/errors'
import { isBudgetReached, isQuotaExceededError } from '../../utils/budgetReached'
import { useGraphStore } from '../graphStore'
import { useLLMStore } from '../llmStore'
import type { GraphState } from '../types/graphState'
import { captureDialogueOrigin, openDialogueId, type DialogueOrigin } from '../utils/dialogueOrigin'
import { buildGenerateNodeRequest } from '../utils/generateNodeRequest'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { announceFailure, announceReceived, announceStart, announceStopped } from './announcements'
import { warnIfBudgetNear } from './budget'
import { openJobStream, type JobEnd } from './jobStream'
import {
  ACTIVE_STATUSES,
  draftChoicesOf,
  hasDraftText,
  lostStream,
  resultNodeOf,
  TARGET_CHANGED_MESSAGE,
  writeSlotKey,
  type WriteSlotGeneration,
} from './model'
import { buildOpeningRequest } from './openingRequest'
import { readPersistedJobs, readPersistedResults, writePersistedJobs, type PersistedJob } from './persistence'
import type { Placement } from './placement'
import type { ReplyOptionsModule } from './replyOptions'
import type { SlotGroup, SlotRuntime } from './runtime'
import { blockSlot, dropKey, generationOf, omitKey, patchGeneration, type SlotStore } from './state'
import { resolveTargetIndex } from './targets'

export const CONNECTION_LOST_MESSAGE = 'Connexion au serveur perdue.'

/** Scène d'où part une génération : celle qui est ouverte au geste de l'auteur, même s'il la quitte. */
export interface LaunchScene {
  origin: DialogueOrigin
  getGraph: () => GraphState
  group?: SlotGroup
}

/** Ce qu'un geste demande ; le reste de la génération naît avec le job. */
export type LaunchFields = Pick<
  WriteSlotGeneration,
  'kind' | 'opening' | 'choiceKey' | 'nodeId' | 'replaceIndex' | 'dialogueId' | 'target' | 'instructions'
>

/** Suivi d'une génération qui n'a encore rien reçu. */
const FRESH = {
  draft: EMPTY_GENERATION_DRAFT,
  trace: '',
  costEngagedUsd: 0,
  receivedTokens: 0,
  error: null,
  result: null,
  keepOnStop: false,
}

export function createJobs(
  store: SlotStore,
  runtime: SlotRuntime,
  options: ReplyOptionsModule,
  placement: Placement,
) {
  const setGeneration = (key: string, generation: WriteSlotGeneration): void =>
    store.setState((state) => ({ generations: { ...state.generations, [key]: generation } }))

  const markError = (key: string, runId: number, message: string, code: string, draft?: GenerationDraft | null): void => {
    const generation = generationOf(store, key, runId)
    if (!generation) return
    patchGeneration(store, key, runId, {
      status: 'error',
      error: { message, code, elapsedMs: Date.now() - generation.startedAt },
      ...(draft ? { draft } : {}),
    })
  }

  const fail = (key: string, runId: number, message: string, code: string, draft?: GenerationDraft | null): void => {
    const generation = generationOf(store, key, runId)
    if (!generation || !ACTIVE_STATUSES.has(generation.status)) return
    markError(key, runId, message, code, draft)
    announceFailure(message)
    // La réponse a pu disparaître pendant l'écriture.
    placement.settleWaiting()
  }

  const onStopped = (key: string, runId: number, draft: GenerationDraft | null, costEngagedUsd: number | undefined): void => {
    const generation = generationOf(store, key, runId)
    // `streaming` aussi : le POST d'annulation a pu échouer alors que le serveur s'est arrêté.
    if (!generation || (generation.status !== 'interrupting' && generation.status !== 'streaming')) return
    runtime.closeStream(key)
    patchGeneration(store, key, runId, {
      status: 'interrupted',
      draft: draft ?? generation.draft,
      costEngagedUsd: costEngagedUsd ?? generation.costEngagedUsd,
    })
    announceStopped()
    if (generation.keepOnStop) void placement.keepWaiting(key)
    else placement.settleWaiting()
  }

  /** Job rouvert après un rechargement, inconnu du serveur ou fini sans aucun texte : oublié sans bruit. */
  const forgetResumed = (key: string, runId: number, draft: GenerationDraft | null): boolean => {
    const generation = generationOf(store, key, runId)
    // Interrompu par l'auteur depuis : l'arrêt se montre comme tout autre.
    if (!generation?.resumed || generation.status === 'interrupting') return false
    if (hasDraftText(draft ?? generation.draft)) return false
    dropKey(store, 'generations', key)
    return true
  }

  const onEnd = (key: string, runId: number, event: JobEnd, origin: DialogueOrigin, onUnknownJob?: () => void): void => {
    if (event.type === 'complete') {
      const generation = generationOf(store, key, runId)
      if (!generation) return
      const node = resultNodeOf(event.result)
      const received = readGenerationDraft(node) ?? generation.draft
      void placement.receiveResult(
        key,
        {
          ...generation,
          draft: { ...received, choices: draftChoicesOf(node) ?? received.choices },
          result: {
            response: event.result,
            durationMs: Date.now() - generation.startedAt,
            costUsd: typeof event.cost_usd === 'number' ? event.cost_usd : generation.costEngagedUsd,
            callId: typeof event.call_id === 'string' ? event.call_id : null,
          },
        },
        origin,
      ).then(announceReceived)
      return
    }
    const draft = readGenerationDraft(event.draft)
    if (event.type === 'error' && event.code === 'not_found' && onUnknownJob) {
      markError(key, runId, event.message ?? '', 'not_found')
      onUnknownJob()
      return
    }
    if (forgetResumed(key, runId, draft)) return
    if (event.type === 'cancelled') onStopped(key, runId, draft, event.cost_engaged_usd)
    else fail(key, runId, event.message || 'La génération a échoué.', event.code || 'internal', draft)
  }

  /** `onUnknownJob` : le serveur ne connaît plus ce job ; absent, la génération finit en échec. */
  const follow = (key: string, runId: number, streamUrl: string, origin: DialogueOrigin, onUnknownJob?: () => void): void =>
    runtime.setStream(key, () =>
      openJobStream(streamUrl, {
        onProgress: ({ draft, trace, costEngagedUsd, receivedTokens }) => {
          const generation = generationOf(store, key, runId)
          if (!generation) return
          patchGeneration(store, key, runId, {
            ...(draft ? { draft } : {}),
            ...(trace ? { trace: generation.trace + trace } : {}),
            ...(costEngagedUsd !== undefined ? { costEngagedUsd } : {}),
            ...(receivedTokens !== undefined ? { receivedTokens } : {}),
          })
        },
        onEnd: (event) => {
          runtime.closeStream(key)
          onEnd(key, runId, event, origin, onUnknownJob)
        },
        onLost: () => {
          runtime.closeStream(key)
          fail(key, runId, CONNECTION_LOST_MESSAGE, 'network')
        },
      }),
    )

  /** Rouvre le flux d'un job déjà payé (rechargement, ou « Réessayer » après une coupure). */
  const reopen = (key: string, job: PersistedJob, draft: GenerationDraft, onUnknownJob?: () => void): void => {
    const runId = runtime.nextRunId()
    setGeneration(key, { ...FRESH, ...job, runId, status: 'streaming', draft, resumed: true })
    follow(key, runId, job.streamUrl, captureDialogueOrigin(useGraphStore.getState()), onUnknownJob)
  }

  /** Interrompu ou retiré pendant la préparation : aucun job, donc aucun appel. */
  const isStillWanted = (key: string, runId: number): boolean => generationOf(store, key, runId)?.status === 'starting'

  const createJob = async (
    key: string,
    generation: WriteSlotGeneration,
    getGraph: () => GraphState,
  ): Promise<GenerateNodeJob | null> => {
    if (generation.opening) {
      const request = await buildOpeningRequest(generation.instructions)
      if (!isStillWanted(key, generation.runId)) return null
      return createOpeningJob(generation.kind === 'variant' ? { ...request, variant: true } : request)
    }
    const { target } = generation
    const choiceIndex =
      generation.kind === 'variant'
        ? resolveTargetIndex(getGraph().nodes, target.parentNodeId, generation.choiceKey, target.outcome, generation.nodeId)
        : target.choiceIndex
    if (choiceIndex === undefined) return null
    const built = await buildGenerateNodeRequest(getGraph, target.parentNodeId, generation.instructions, {
      llm_model_identifier: generation.model,
      target_choice_index: choiceIndex,
      ...(target.outcome ? { target_outcome: target.outcome } : {}),
      ...(generation.kind === 'variant' ? { reopen_node_id: generation.nodeId } : {}),
    })
    if (!isStillWanted(key, generation.runId)) return null
    return createGenerateNodeJob(built.request)
  }

  const start = async (key: string, generation: WriteSlotGeneration, { origin, getGraph }: LaunchScene): Promise<void> => {
    const { runId } = generation
    try {
      const job = await createJob(key, generation, getGraph)
      const wanted = isStillWanted(key, runId)
      if (!job) {
        if (wanted) fail(key, runId, TARGET_CHANGED_MESSAGE, 'target')
        return
      }
      if (!wanted) {
        // Interrompu ou retiré pendant la création : le job ne doit rien dépenser pour personne.
        void cancelGenerateNodeJob(job.job_id).catch(() => {})
        return
      }
      patchGeneration(store, key, runId, { status: 'streaming', jobId: job.job_id, streamUrl: job.stream_url })
      follow(key, runId, job.stream_url, origin)
    } catch (error) {
      if (!generationOf(store, key, runId)) return
      if (isQuotaExceededError(error)) {
        dropKey(store, 'generations', key)
        announceFailure(getErrorMessage(error))
        const budget = await getBudget().catch(() => null)
        if (isBudgetReached(budget)) store.setState({ reachedBudget: budget })
        else blockSlot(store, key, getErrorMessage(error))
        return
      }
      fail(key, runId, getErrorMessage(error), 'request')
    }
  }

  /** Pose une génération à la clé et la lance ; faux si la clé est occupée ou le budget atteint. */
  const launch = async (
    key: string,
    fields: LaunchFields,
    expectedTokens: number | null,
    from: LaunchScene = {
      origin: captureDialogueOrigin(useGraphStore.getState()),
      getGraph: useGraphStore.getState,
    },
  ): Promise<boolean> => {
    const { reachedBudget, generations } = store.getState()
    if (reachedBudget || (generations[key] && ACTIVE_STATUSES.has(generations[key].status))) return false
    runtime.closeStream(key)
    const generation: WriteSlotGeneration = {
      ...FRESH,
      ...fields,
      model: useLLMStore.getState().model,
      runId: runtime.nextRunId(),
      status: 'starting',
      jobId: null,
      expectedTokens,
      startedAt: Date.now(),
      streamUrl: null,
      resumed: false,
    }
    if (from.group) runtime.groups.set(generation.runId, from.group)
    // Avant tout `await` : un second CTRL+↵ voit déjà l'emplacement occupé.
    setGeneration(key, generation)
    announceStart(runtime, key, generation.runId)
    dropKey(store, 'blocked', key)
    await start(key, generation, from)
    warnIfBudgetNear(runtime)
    return true
  }

  const interrupt = async (key: string): Promise<void> => {
    const generation = store.getState().generations[key]
    if (!generation) return
    const { runId } = generation
    if (generation.status === 'starting') {
      // Le job n'existe pas encore : `start` l'annulera à sa création.
      patchGeneration(store, key, runId, { status: 'interrupted' })
      announceStopped()
      return
    }
    if (generation.status !== 'streaming' || !generation.jobId) return
    patchGeneration(store, key, runId, { status: 'interrupting' })
    try {
      const response = await cancelGenerateNodeJob(generation.jobId)
      if (response.success) {
        onStopped(key, runId, readGenerationDraft(response.draft), response.cost_engaged_usd)
        return
      }
    } catch (error) {
      console.warn('Interruption de la génération refusée :', error)
    }
    // Appel déjà terminé (donc payé) : le `complete` qui suit pose le résultat.
    if (generationOf(store, key, runId)?.status === 'interrupting') {
      patchGeneration(store, key, runId, { status: 'streaming', keepOnStop: false })
    }
  }

  const keepWritten = async (key: string): Promise<string | null> => {
    const generation = store.getState().generations[key]
    if (!generation || !ACTIVE_STATUSES.has(generation.status)) return placement.keepWaiting(key)
    patchGeneration(store, key, generation.runId, { keepOnStop: true })
    await interrupt(key)
    return null
  }

  const discard = (key: string): void => {
    const generation = store.getState().generations[key]
    if (!generation) return
    runtime.closeStream(key)
    if (ACTIVE_STATUSES.has(generation.status) && generation.jobId) {
      void cancelGenerateNodeJob(generation.jobId).catch(() => {})
    }
    dropKey(store, 'generations', key)
  }

  /** Textes payés gardés sur ce poste, rendus à leur emplacement puis confrontés à la scène. */
  const restoreResults = (dialogueId: string): void => {
    const streams = new Map(Object.values(readPersistedJobs()).map((job) => [job.jobId, job.streamUrl]))
    const restored: Record<string, WriteSlotGeneration> = {}
    for (const [key, stored] of Object.entries(readPersistedResults())) {
      if (stored.dialogueId !== dialogueId || store.getState().generations[key]) continue
      restored[key] = {
        ...FRESH,
        ...stored,
        runId: runtime.nextRunId(),
        status: stored.status ?? 'ready',
        costEngagedUsd: stored.costEngagedUsd ?? stored.result?.costUsd ?? 0,
        error: stored.error ?? null,
        streamUrl: streams.get(stored.jobId) ?? null,
        resumed: false,
      }
    }
    if (Object.keys(restored).length > 0) {
      store.setState((state) => ({ generations: { ...state.generations, ...restored } }))
    }
    placement.settleWaiting()
  }

  const resumeJobs = (dialogueId: string): void => {
    const graph = useGraphStore.getState()
    // En lecture seule, un texte repris se poserait sans être enregistré : il attend sur ce poste.
    if (openDialogueId(graph) !== dialogueId || isSceneReadOnly(graph)) return
    restoreResults(dialogueId)
    const held = Object.entries(store.getState().generations)
    const jobs = Object.entries(readPersistedJobs()).flatMap(([storedKey, job]) => {
      if (job.dialogueId !== dialogueId) return []
      const [heldKey, holder] = held.find(([, generation]) => generation.jobId === job.jobId) ?? []
      return holder && !lostStream(holder) ? [] : [{ storedKey, job, heldKey, draft: holder?.draft ?? EMPTY_GENERATION_DRAFT }]
    })
    // Retirés avant toute reprise : un job déplacé sur la clé d'un autre ne doit pas l'effacer.
    writePersistedJobs(jobs.reduce((kept, { storedKey }) => omitKey(kept, storedKey), readPersistedJobs()))
    for (const { heldKey } of jobs) if (heldKey) dropKey(store, 'generations', heldKey)
    for (const { storedKey, job, draft } of jobs) {
      let key = storedKey
      let { target } = job
      if (job.kind === 'continuation') {
        // Réponse déplacée depuis : l'emplacement s'affiche à son rang actuel.
        const index = resolveTargetIndex(graph.nodes, target.parentNodeId, job.choiceKey, target.outcome)
        if (index !== undefined) target = { ...target, choiceIndex: index }
        key = writeSlotKey(dialogueId, target)
      }
      // Réponse disparue et rang repris par une autre : suivi à part, son texte ira aux sans place.
      if (store.getState().generations[key]) key = `${key}|${job.jobId}`
      if (job.kind === 'variant' && job.nodeId) options.seedReply(graph.nodes, dialogueId, job.nodeId)
      reopen(key, { ...job, target }, draft)
    }
  }

  return { launch, reopen, interrupt, keepWritten, discard, resumeJobs }
}

export type Jobs = ReturnType<typeof createJobs>

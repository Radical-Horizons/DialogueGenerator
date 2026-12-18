/**
 * Lot par emplacement de la scène ouverte (story 20.12 lot B) : réglage du tiroir, aperçu
 * serveur (aucun appel LLM), lancement, suivi par sondage et pose des résultats au fil de l'eau.
 *
 * Le serveur n'écrit jamais le document : chaque résultat `ok` est posé ici par
 * `writeSlotStore.applyLotArrival` (À VALIDER, une étape d'undo, option et provenance), une seule
 * fois, et seulement dans le dialogue du lot, ouvert. À l'ouverture d'une scène,
 * `resumeForDialogue` relit son lot, pose ce qui attend et reprend le suivi.
 *
 * Lot C : revue en série. La file se dérive du job et des nœuds (`lotReviewQueue`) ; le store ne
 * garde que l'ouverture, la ligne courante (clé d'emplacement) et les rejets de la session.
 */
import { create } from 'zustand'
import {
  abandonSceneLot,
  acknowledgeSceneLotResults,
  cancelSceneLot,
  getSceneLot,
  getSceneLotForDialogue,
  previewSceneLot,
  startSceneLot,
  type SceneLotGeneration,
  type SceneLotJob,
  type SceneLotPreviewResponse,
} from '../api/sceneLots'
import { getBudget } from '../api/costs'
import { getErrorMessage } from '../types/errors'
import { isBudgetReached, isQuotaExceededError } from '../utils/budgetReached'
import {
  buildParentSpec,
  buildSceneBatchCommonBody,
  serializeSceneLotNodes,
} from '../utils/sceneLotRequest'
import { TEST_RESULT_EDGE_CONFIG } from '../utils/graphEdgeBuilders'
import {
  isTransientPollError,
  MAX_TRANSIENT_POLL_FAILURES,
  pollErrorMessage,
  TRANSIENT_POLL_DELAY_MS,
} from './batchJobPolling'
import { useGraphStore } from './graphStore'
import { useWriteSlotStore } from './writeSlotStore'
import {
  DEFAULT_LOT_SETTINGS,
  depthApplies,
  lotPhase,
  lotReviewQueue,
  lotSlotChoiceKey,
  nextPending,
  nodeStatusMap,
  scopeAvailable,
  type LotAnchor,
  type LotSettings,
} from '../components/scene/lot/sceneLotModel'

const POLL_INTERVAL_MS = 800

export interface LotLaunchError {
  message: string
  /** Budget mensuel atteint : plafond, pour `BudgetReachedNotice`. */
  budgetQuota?: number
}

interface SceneLotState {
  /** Dialogue de la scène ouverte, celui que suit le store. */
  dialogueId: string | null
  drawerOpen: boolean
  settings: LotSettings
  anchor: LotAnchor | null
  preview: SceneLotPreviewResponse | null
  previewLoading: boolean
  previewError: string | null
  launching: boolean
  launchError: LotLaunchError | null
  job: SceneLotJob | null
  /** Le lot reprend son sondage après une coupure ; message si le suivi a échoué. */
  pollError: string | null
  /** Marques du lot dans le Script. */
  marksVisible: boolean
  /** Lecture seule : le lot se suit (barre d'état) sans qu'aucun résultat soit posé. */
  readOnly: boolean
  /** Revue en série ouverte (mode de la scène, par-dessus la vue). */
  reviewOpen: boolean
  /** Ligne courante de la revue (clé d'emplacement) ; `null` = revue terminée. */
  reviewCurrent: string | null
  /** Emplacements rejetés pendant cette session (leur nœud est parti) : lignes REJETÉE. */
  reviewRejected: Set<string>

  openDrawer: () => void
  closeDrawer: () => void
  toggleDrawer: () => void
  setSettings: (patch: Partial<LotSettings>) => void
  setAnchor: (anchor: LotAnchor | null) => void
  setMarksVisible: (visible: boolean) => void
  refreshPreview: () => Promise<void>
  launch: () => Promise<void>
  cancel: () => Promise<void>
  resume: () => Promise<void>
  abandon: () => Promise<void>
  resumeForDialogue: (dialogueId: string, options?: { readOnly?: boolean }) => Promise<void>
  /** Ouvre la revue sur la première réplique À VALIDER ; ferme le tiroir. */
  openReview: () => void
  closeReview: () => void
  setReviewCurrent: (slotKey: string | null) => void
  markReviewRejected: (slotKey: string) => void
  reset: () => void
}

const EMPTY_REVIEW = { reviewOpen: false, reviewCurrent: null, reviewRejected: new Set<string>() }

let previewSeq = 0
let pollGeneration = 0
/** Résultats déjà traités (`job|emplacement`) : posés, ou refusés pour une raison durable. */
const handled = new Set<string>()
let applyChain: Promise<void> = Promise.resolve()

function sameAnchor(a: LotAnchor | null, b: LotAnchor | null): boolean {
  return a?.parentNodeId === b?.parentNodeId && a?.choiceIndex === b?.choiceIndex
}

/** Parents ayant au moins une suite ouverte : ceux dont l'aperçu ou le lot peut avoir besoin. */
function parentsWithOpenSlots(nodes: SceneLotGeneration['dialogue_nodes']): string[] {
  const list = nodes ?? []
  const ids = new Set(list.map((node) => node.id))
  const leads = (target: unknown) => typeof target === 'string' && target !== '' && target !== 'END' && ids.has(target)
  return list
    .filter((node) =>
      node.choices.some((raw) => {
        const choice = raw as Record<string, unknown>
        const test = choice.test
        if (typeof test === 'string' && test.trim()) {
          return TEST_RESULT_EDGE_CONFIG.some(({ field }) => !leads(choice[field]))
        }
        return !leads(choice.targetNode) && choice.intendedEnd !== true
      }),
    )
    .map((node) => node.id)
}

/** Corps commun du lot : nœuds de la scène, réglages et une requête par parent demandé. */
async function generationBody(parentIds: string[]): Promise<SceneLotGeneration> {
  const nodes = useGraphStore.getState().nodes
  const common = await buildSceneBatchCommonBody(parentIds[0] ?? null)
  const parents = parentIds.flatMap((id) => {
    const spec = buildParentSpec(id)
    return spec ? [spec] : []
  })
  return { ...common, dialogue_nodes: serializeSceneLotNodes(nodes), parents }
}

function errorCode(error: unknown): { status?: number; code?: string; jobId?: string; message?: string } {
  const response = (error as {
    response?: { status?: number; data?: { error?: { code?: string; message?: string; details?: { job_id?: string } } } }
  })?.response
  return {
    status: response?.status,
    code: response?.data?.error?.code,
    jobId: response?.data?.error?.details?.job_id,
    message: response?.data?.error?.message,
  }
}

function isActive(job: SceneLotJob | null): boolean {
  return lotPhase(job) === 'running'
}

/** À suivre : lot en cours, ou interrompu dont l'appel en cours n'est pas encore arrivé. */
function isLive(job: SceneLotJob | null): boolean {
  return isActive(job) || job?.busy === true
}


function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Pose, dans l'ordre du lot, les résultats `ok` pas encore traités (dialogue du lot ouvert), puis
 * les note au serveur (`applied`) : un résultat posé, déjà là ou sans cible ne revient jamais,
 * même rejeté ou annulé puis la scène rechargée.
 */
function applyResults(job: SceneLotJob): Promise<void> {
  applyChain = applyChain.then(async () => {
    const acked: string[] = []
    const ack = () => {
      if (acked.length === 0) return
      void acknowledgeSceneLotResults(job.job_id, acked).catch((error) => {
        console.error('Lot : accusé de pose non enregistré', error)
      })
    }
    for (const slot of job.slots) {
      const result = job.results[slot.key]
      const id = `${job.job_id}|${slot.key}`
      if (result?.status !== 'ok' || !result.response || result.applied || handled.has(id)) continue
      const outcome =
        slot.outcome_rank === null || slot.outcome_rank === undefined
          ? null
          : TEST_RESULT_EDGE_CONFIG[slot.outcome_rank]?.handleId ?? null
      let applied: Awaited<ReturnType<ReturnType<typeof useWriteSlotStore.getState>['applyLotArrival']>>
      try {
        applied = await useWriteSlotStore.getState().applyLotArrival({
          dialogueId: job.dialogue_id,
          parentNodeId: slot.parent_node_id,
          choiceKey: lotSlotChoiceKey(slot),
          outcome,
          response: result.response,
          costUsd: result.cost_usd ?? 0,
          callId: result.call_id ?? null,
          model: job.model_id ?? null,
        })
      } catch (error) {
        console.error('Lot : résultat non posé', slot.key, error)
        handled.add(id)
        continue
      }
      // Autre dialogue ouvert : le résultat attend la réouverture.
      if (applied === 'closed') break
      handled.add(id)
      acked.push(slot.key)
    }
    ack()
  })
  return applyChain
}

export const useSceneLotStore = create<SceneLotState>((set, get) => {
  const follow = async (jobId: string) => {
    const generation = ++pollGeneration
    let failures = 0
    while (generation === pollGeneration) {
      await sleep(POLL_INTERVAL_MS)
      if (generation !== pollGeneration) return
      try {
        const job = await getSceneLot(jobId)
        failures = 0
        if (generation !== pollGeneration) return
        set({ job, pollError: null })
        if (!get().readOnly) await applyResults(job)
        if (!isLive(job)) return
      } catch (error) {
        if (isTransientPollError(error) && failures < MAX_TRANSIENT_POLL_FAILURES) {
          failures += 1
          await sleep(TRANSIENT_POLL_DELAY_MS)
          continue
        }
        if (generation === pollGeneration) set({ pollError: pollErrorMessage(error, 'Suivi du lot interrompu') })
        return
      }
    }
  }

  const adopt = async (job: SceneLotJob) => {
    set({ job, launchError: null, pollError: null })
    if (!get().readOnly) await applyResults(job)
    if (isLive(job)) void follow(job.job_id)
  }

  const reportLaunchError = async (error: unknown) => {
    const info = errorCode(error)
    // Appel interrompu pas encore arrivé : on continue de suivre le lot, sans erreur.
    const following = info.status === 409 && info.code === 'JOB_ALREADY_RUNNING' ? info.jobId ?? get().job?.job_id : undefined
    if (following) {
      try {
        await adopt(await getSceneLot(following))
      } catch (adoptError) {
        set({ launchError: { message: getErrorMessage(adoptError) } })
      }
      return
    }
    if (info.status === 409 && info.code === 'SCENE_LOT_EXISTS' && info.jobId) {
      try {
        await adopt(await getSceneLot(info.jobId))
        return
      } catch (adoptError) {
        set({ launchError: { message: getErrorMessage(adoptError) } })
        return
      }
    }
    if (isQuotaExceededError(error)) {
      let budgetQuota: number | undefined
      try {
        const budget = await getBudget()
        if (isBudgetReached(budget)) budgetQuota = budget.quota
      } catch {
        // La raison du serveur suffit.
      }
      set({ launchError: { message: info.message ?? getErrorMessage(error), budgetQuota } })
      return
    }
    set({ launchError: { message: info.message ?? getErrorMessage(error) } })
    if (info.status === 422) void get().refreshPreview()
  }

  return {
    dialogueId: null,
    drawerOpen: false,
    settings: DEFAULT_LOT_SETTINGS,
    anchor: null,
    preview: null,
    previewLoading: false,
    previewError: null,
    launching: false,
    launchError: null,
    job: null,
    pollError: null,
    marksVisible: true,
    readOnly: false,
    ...EMPTY_REVIEW,

    openDrawer: () => {
      // Un seul des deux à la fois : le tiroir remplace la revue (board `Lot`).
      set({ drawerOpen: true, launchError: null, reviewOpen: false })
      if (lotPhase(get().job) === 'setup') void get().refreshPreview()
    },
    closeDrawer: () => set({ drawerOpen: false }),
    toggleDrawer: () => (get().drawerOpen ? get().closeDrawer() : get().openDrawer()),

    setSettings: (patch) => {
      const next = { ...get().settings, ...patch }
      if (!depthApplies(next.scope) && patch.depthOn === undefined && patch.scope !== undefined) next.depthOn = false
      set({ settings: next, launchError: null })
      void get().refreshPreview()
    },

    setAnchor: (anchor) => {
      if (sameAnchor(anchor, get().anchor)) return
      set({ anchor })
      // Les comptes des portées réponse et réplique suivent l'ancre, même si la portée retenue est autre.
      const { drawerOpen, job } = get()
      if (drawerOpen && lotPhase(job) === 'setup') {
        void get().refreshPreview()
      }
    },

    setMarksVisible: (marksVisible) => set({ marksVisible }),

    refreshPreview: async () => {
      const seq = ++previewSeq
      const { anchor } = get()
      let { settings } = get()
      // Ancre partie : la portée passe visiblement à la scène, jamais un repli silencieux.
      if (!scopeAvailable(settings.scope, anchor)) {
        settings = { ...settings, scope: 'scene' }
        set({ settings })
      }
      set({ previewLoading: true, previewError: null })
      try {
        const nodes = serializeSceneLotNodes(useGraphStore.getState().nodes)
        const scope = settings.scope
        const body = await generationBody(parentsWithOpenSlots(nodes))
        const preview = await previewSceneLot({
          ...body,
          scope,
          // L'ancre part toujours : le serveur compte alors les quatre portées, quelle que soit la retenue.
          parent_node_id: anchor?.parentNodeId ?? null,
          choice_index: anchor?.choiceIndex ?? null,
          filters: {
            skip_empty_responses: settings.skipEmpty,
            skip_unreached: settings.skipUnreached,
            max_depth: settings.depthOn && depthApplies(scope) ? settings.depth : null,
          },
        })
        if (seq !== previewSeq) return
        set({ preview, previewLoading: false })
      } catch (error) {
        if (seq !== previewSeq) return
        set({ previewLoading: false, previewError: errorCode(error).message ?? getErrorMessage(error) })
      }
    },

    launch: async () => {
      const { preview, previewLoading, previewError, launching, job, dialogueId, readOnly } = get()
      // Aperçu en cours ou en échec : ce qui partirait n'est pas celui affiché.
      if (launching || previewLoading || previewError || readOnly) return
      if (!preview || preview.slots.length === 0 || !dialogueId) return
      if (lotPhase(job) !== 'setup') return
      set({ launching: true, launchError: null })
      try {
        const parentIds = [...new Set(preview.slots.map((slot) => slot.parent_node_id))]
        const created = await startSceneLot({
          ...(await generationBody(parentIds)),
          dialogue_id: dialogueId,
          slot_keys: preview.slots.map((slot) => slot.key),
        })
        await adopt(created)
      } catch (error) {
        await reportLaunchError(error)
      } finally {
        set({ launching: false })
      }
    },

    cancel: async () => {
      const job = get().job
      if (!job || !isActive(job)) return
      try {
        set({ job: await cancelSceneLot(job.job_id) })
      } catch (error) {
        set({ pollError: getErrorMessage(error) })
      }
    },

    resume: async () => {
      const { job, launching, dialogueId, readOnly } = get()
      if (!job || launching || readOnly || job.busy || lotPhase(job) !== 'interrupted' || !dialogueId) return
      set({ launching: true, launchError: null })
      try {
        const parentIds = [...new Set(job.slots.map((slot) => slot.parent_node_id))]
        const resumed = await startSceneLot({
          ...(await generationBody(parentIds)),
          dialogue_id: dialogueId,
          slot_keys: [],
          resume_job_id: job.job_id,
        })
        await adopt(resumed)
      } catch (error) {
        await reportLaunchError(error)
      } finally {
        set({ launching: false })
      }
    },

    abandon: async () => {
      const job = get().job
      // Appel en cours : son résultat, payé, doit encore arriver.
      if (!job || job.busy || get().readOnly) return
      try {
        await abandonSceneLot(job.job_id)
        pollGeneration += 1
        set({ job: null, pollError: null, launchError: null, ...EMPTY_REVIEW, reviewRejected: new Set() })
        void get().refreshPreview()
      } catch (error) {
        set({ pollError: getErrorMessage(error) })
      }
    },

    resumeForDialogue: async (dialogueId, options) => {
      set({ readOnly: options?.readOnly === true })
      if (get().dialogueId !== dialogueId) {
        pollGeneration += 1
        set({
          dialogueId,
          drawerOpen: false,
          job: null,
          preview: null,
          previewError: null,
          launchError: null,
          pollError: null,
          anchor: null,
          ...EMPTY_REVIEW,
          reviewRejected: new Set(),
        })
      }
      try {
        const job = await getSceneLotForDialogue(dialogueId)
        if (get().dialogueId !== dialogueId) return
        if (!job) {
          set({ job: null })
          return
        }
        await adopt(job)
      } catch {
        // Lot inconnu ou serveur absent : rien à reprendre.
      }
    },

    openReview: () => {
      const { job, readOnly } = get()
      if (!job || readOnly) return
      const queue = lotReviewQueue(job, nodeStatusMap(useGraphStore.getState().nodes), get().reviewRejected)
      const first = nextPending(queue, -1, 1)
      set({ reviewOpen: true, drawerOpen: false, reviewCurrent: first < 0 ? null : queue[first].slot.key })
    },

    closeReview: () => set({ reviewOpen: false }),

    setReviewCurrent: (reviewCurrent) => set({ reviewCurrent }),

    markReviewRejected: (slotKey) => set((state) => ({ reviewRejected: new Set(state.reviewRejected).add(slotKey) })),

    reset: () => {
      pollGeneration += 1
      previewSeq += 1
      handled.clear()
      applyChain = Promise.resolve()
      set({
        dialogueId: null,
        drawerOpen: false,
        settings: DEFAULT_LOT_SETTINGS,
        anchor: null,
        preview: null,
        previewLoading: false,
        previewError: null,
        launching: false,
        launchError: null,
        job: null,
        pollError: null,
        marksVisible: true,
        readOnly: false,
        ...EMPTY_REVIEW,
        reviewRejected: new Set(),
      })
    },
  }
})

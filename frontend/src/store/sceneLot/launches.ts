/** Départ, reprise, interruption et abandon d'un lot : chaque réponse du serveur ne vaut que pour la scène qui l'a demandée. */
import { getBudget } from '../../api/costs'
import {
  abandonSceneLot,
  cancelSceneLot,
  getSceneLot,
  startSceneLot,
  type SceneLotCreateRequest,
} from '../../api/sceneLots'
import { failureMessage, getErrorMessage, readApiError } from '../../types/errors'
import { isBudgetReached, isQuotaExceededError } from '../../utils/budgetReached'
import { lotPhase } from '../../utils/sceneLotModel'
import { announceLotEnd, announceLotFailure } from './announcements'
import type { Following } from './following'
import { generationBody } from './request'
import type { LotClaim, LotRuntime } from './runtime'
import { clearRefusals, LOT_WILL_WRITE_MESSAGE } from './slotGuard'
import { emptyReview, isLive, type LotLaunchError, type LotSlot, type LotStore, type SceneLotActions } from './state'

/** Plafond du budget mensuel s'il est atteint ; illisible, la raison du serveur suffit. */
async function reachedQuota(): Promise<number | undefined> {
  try {
    const budget = await getBudget()
    return isBudgetReached(budget) ? budget.quota : undefined
  } catch {
    return undefined
  }
}

export function createLaunches(
  { getState, setState }: LotStore,
  runtime: LotRuntime,
  adopt: Following['adopt'],
): Pick<SceneLotActions, 'launch' | 'resume' | 'cancel' | 'abandon'> {
  /** Le serveur a répondu : le lot adopté prend le relais, ou ses suites redeviennent libres. */
  const releaseClaim = (claim: LotClaim): void => {
    runtime.claims.delete(claim)
    if (!isLive(getState().job)) clearRefusals(LOT_WILL_WRITE_MESSAGE)
  }

  const reportLaunchError = async (error: unknown, dialogueId: string): Promise<void> => {
    const isHere = () => getState().dialogueId === dialogueId
    const show = (launchError: LotLaunchError) => {
      if (!isHere()) return
      setState({ launchError })
      announceLotFailure(launchError.message)
    }
    if (!isHere()) return
    const refusal = readApiError(error)
    const jobId = typeof refusal.details?.job_id === 'string' ? refusal.details.job_id : undefined
    let existing: string | undefined
    if (refusal.status === 409) {
      if (refusal.code === 'SCENE_LOT_EXISTS') existing = jobId
      // Appel interrompu pas encore arrivé : on continue de suivre le lot, sans erreur.
      if (refusal.code === 'JOB_ALREADY_RUNNING') existing = jobId ?? getState().job?.job_id
    }
    if (existing) {
      try {
        await adopt(await getSceneLot(existing), dialogueId)
      } catch (adoptError) {
        show({ message: getErrorMessage(adoptError) })
      }
      return
    }
    const message = getErrorMessage(error)
    if (isQuotaExceededError(error)) {
      show({ message, budgetQuota: await reachedQuota() })
      return
    }
    show({ message })
    if (refusal.status === 422) void getState().refreshPreview()
  }

  const reportFailure = (what: string, error: unknown, dialogueId: string | null): void => {
    if (getState().dialogueId !== dialogueId) return
    const pollError = failureMessage(what, error)
    setState({ pollError })
    announceLotFailure(pollError)
  }

  /** `awaited` : suites que ce départ va écrire ; `slots` : toutes celles du lot. */
  const start = async (
    dialogueId: string,
    { awaited, slots }: { awaited: LotSlot[]; slots: LotSlot[] },
    request: Pick<SceneLotCreateRequest, 'slot_keys' | 'resume_job_id'>,
  ): Promise<void> => {
    const seq = ++runtime.launchSeq
    const claim: LotClaim = { dialogueId, slots: awaited }
    runtime.claims.add(claim)
    setState({ launching: true, launchError: null })
    try {
      const body = await generationBody([...new Set(slots.map((slot) => slot.parent_node_id))])
      await adopt(await startSceneLot({ ...body, dialogue_id: dialogueId, ...request }), dialogueId)
    } catch (error) {
      await reportLaunchError(error, dialogueId)
    } finally {
      releaseClaim(claim)
      if (seq === runtime.launchSeq) setState({ launching: false })
    }
  }

  return {
    launch: async () => {
      const { preview, previewLoading, previewError, launching, job, dialogueId, readOnly } = getState()
      // Aperçu en cours ou en échec : ce qui partirait n'est pas celui affiché.
      if (launching || previewLoading || previewError || readOnly) return
      if (!preview || preview.slots.length === 0 || !dialogueId) return
      if (lotPhase(job) !== 'setup') return
      const { slots } = preview
      await start(dialogueId, { awaited: slots, slots }, { slot_keys: slots.map((slot) => slot.key) })
    },

    resume: async () => {
      const { job, launching, dialogueId, readOnly } = getState()
      if (!job || launching || readOnly || job.busy || lotPhase(job) !== 'interrupted' || !dialogueId) return
      const awaited = job.slots.filter((slot) => job.results[slot.key]?.status !== 'ok')
      await start(dialogueId, { awaited, slots: job.slots }, { slot_keys: [], resume_job_id: job.job_id })
    },

    cancel: async () => {
      const { job, dialogueId } = getState()
      if (!job || lotPhase(job) !== 'running') return
      try {
        const cancelled = await cancelSceneLot(job.job_id)
        if (getState().dialogueId !== dialogueId) return
        setState({ job: cancelled })
        announceLotEnd(runtime, cancelled)
      } catch (error) {
        reportFailure('Lot non interrompu', error, dialogueId)
      }
    },

    abandon: async () => {
      const { job, dialogueId, readOnly } = getState()
      // Appel en cours : son résultat, payé, doit encore arriver.
      if (!job || job.busy || readOnly) return
      try {
        await abandonSceneLot(job.job_id)
        if (getState().dialogueId !== dialogueId) return
        runtime.followSeq += 1
        setState({ job: null, pollError: null, launchError: null, ...emptyReview() })
        void getState().refreshPreview()
      } catch (error) {
        reportFailure('Lot non abandonné', error, dialogueId)
      }
    },
  }
}

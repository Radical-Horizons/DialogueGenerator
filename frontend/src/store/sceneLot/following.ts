/** Suivi d'un lot : relu à l'ouverture de la scène, puis sondé jusqu'à sa fin, ses résultats posés au fil de l'eau. */
import { getSceneLot, getSceneLotForDialogue, type SceneLotJob } from '../../api/sceneLots'
import {
  isTransientPollError,
  MAX_TRANSIENT_POLL_FAILURES,
  pollErrorMessage,
  TRANSIENT_POLL_DELAY_MS,
} from '../batchJobPolling'
import { announceLotEnd, announceLotFailure, expectLotEnd } from './announcements'
import { applyResults } from './arrivals'
import type { LotRuntime } from './runtime'
import { emptyScene, isLive, type LotStore, type SceneLotActions } from './state'

const POLL_INTERVAL_MS = 800

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Lot de la scène, relu après une coupure passagère. */
async function readLotOf(runtime: LotRuntime, dialogueId: string): Promise<SceneLotJob | null> {
  for (let failures = 0; ; failures += 1) {
    try {
      return await getSceneLotForDialogue(dialogueId)
    } catch (error) {
      const stillOpen = runtime.reading?.dialogueId === dialogueId
      if (!stillOpen || !isTransientPollError(error) || failures >= MAX_TRANSIENT_POLL_FAILURES) throw error
      await sleep(TRANSIENT_POLL_DELAY_MS)
    }
  }
}

export function createFollowing({ getState, setState }: LotStore, runtime: LotRuntime) {
  const show = async (job: SceneLotJob): Promise<void> => {
    if (!getState().readOnly) await applyResults(runtime, job)
  }

  const follow = async (jobId: string): Promise<void> => {
    const seq = ++runtime.followSeq
    let failures = 0
    while (seq === runtime.followSeq) {
      await sleep(POLL_INTERVAL_MS)
      if (seq !== runtime.followSeq) return
      try {
        const job = await getSceneLot(jobId)
        failures = 0
        if (seq !== runtime.followSeq) return
        setState({ job, pollError: null })
        await show(job)
        if (seq !== runtime.followSeq) return
        announceLotEnd(runtime, job)
        if (!isLive(job)) return
      } catch (error) {
        if (isTransientPollError(error) && failures < MAX_TRANSIENT_POLL_FAILURES) {
          failures += 1
          await sleep(TRANSIENT_POLL_DELAY_MS)
          continue
        }
        if (seq === runtime.followSeq) {
          const pollError = pollErrorMessage(error, 'Suivi du lot interrompu')
          setState({ pollError })
          announceLotFailure(pollError)
        }
        return
      }
    }
  }

  /** `dialogueId` : scène d'où vient la demande. Une réponse arrivée sur une autre scène est ignorée. */
  const adopt = async (job: SceneLotJob, dialogueId: string): Promise<void> => {
    if (getState().dialogueId !== dialogueId) return
    setState({ job, launchError: null, pollError: null })
    expectLotEnd(runtime, job)
    await show(job)
    if (getState().dialogueId === dialogueId) announceLotEnd(runtime, job)
    if (isLive(job) && getState().dialogueId === dialogueId) void follow(job.job_id)
  }

  const resumeForDialogue: SceneLotActions['resumeForDialogue'] = async (dialogueId, options) => {
    setState({ readOnly: options?.readOnly === true })
    if (getState().dialogueId !== dialogueId) {
      runtime.leaveScene()
      setState({ dialogueId, ...emptyScene() })
    }
    // Jusqu'à la fin de la lecture, une génération demandée attend : le lot écrit peut-être sa suite.
    const endReading = runtime.startReading(dialogueId)
    try {
      const job = await readLotOf(runtime, dialogueId)
      if (job) {
        const adopting = adopt(job, dialogueId)
        endReading()
        await adopting
      } else if (getState().dialogueId === dialogueId) setState({ job: null })
    } catch {
      // Lot inconnu ou serveur absent : rien à reprendre.
    } finally {
      endReading()
    }
  }

  return { adopt, resumeForDialogue }
}

export type Following = ReturnType<typeof createFollowing>

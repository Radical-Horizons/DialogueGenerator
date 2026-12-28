/** Ce qu'un lot annonce au lecteur d'écran : sa fin, son interruption, ses échecs. Chaque réplique reçue, non. */
import type { SceneLotJob } from '../../api/sceneLots'
import {
  errorCount,
  interruptionReason,
  lotPhase,
  lotReviewQueue,
  nodeStatusMap,
  okCount,
} from '../../utils/sceneLotModel'
import { announce } from '../announcerStore'
import { useGraphStore } from '../graphStore'
import type { LotRuntime } from './runtime'

const suitesDone = (job: SceneLotJob): string => {
  const done = okCount(job)
  return `${done} ${done > 1 ? 'suites' : 'suite'} sur ${job.total}`
}

function lotEndMessage(job: SceneLotJob): string {
  if (lotPhase(job) === 'interrupted') {
    const reason = interruptionReason(job)
    return `Lot interrompu : ${suitesDone(job)}, ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`
  }
  const pending = lotReviewQueue(job, nodeStatusMap(useGraphStore.getState().nodes), new Set()).filter(
    (row) => row.status === 'pending',
  ).length
  const errors = errorCount(job)
  return [
    `Lot terminé : ${suitesDone(job)}`,
    ...(errors > 0 ? [`${errors} en erreur`] : []),
    ...(pending > 0 ? [`${pending} à valider`] : []),
  ].join(', ')
}

/** Lot adopté : sa fin ne s'annoncera que s'il est vu en cours. */
export function expectLotEnd(runtime: LotRuntime, job: SceneLotJob): void {
  if (lotPhase(job) === 'running') runtime.runningJobId = job.job_id
}

/** À appeler à chaque état reçu, ses résultats posés : le premier état fini d'un lot attendu s'annonce. */
export function announceLotEnd(runtime: LotRuntime, job: SceneLotJob): void {
  if (lotPhase(job) === 'running' || runtime.runningJobId !== job.job_id) return
  runtime.runningJobId = null
  announce(lotEndMessage(job), 'lot', { urgent: job.status === 'error' })
}

export const announceLotFailure = (message: string): void => announce(message, 'lot', { urgent: true })

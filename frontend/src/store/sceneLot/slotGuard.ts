/** Une suite n'est jamais payée deux fois : ce que le lot va écrire est refusé à l'emplacement isolé. */
import type { SceneLotJob } from '../../api/sceneLots'
import { TEST_RESULT_EDGE_CONFIG } from '../../utils/graphEdgeBuilders'
import { lotPhase, lotSlotChoiceKey } from '../../utils/sceneLotModel'
import type { SlotIdentity } from '../writeSlot/model'
import { useWriteSlotStore } from '../writeSlotStore'
import type { LotRuntime } from './runtime'
import type { LotSlot } from './state'

export const LOT_WILL_WRITE_MESSAGE =
  'Le lot en cours doit encore écrire cette suite : la générer ici la paierait deux fois. Vous pouvez toujours la taper.'

export const LOT_READING_MESSAGE = 'Le lot de cette scène est en cours de lecture : réessayez dans un instant.'

/** Un résultat du lot, distinct d'un lot à l'autre. */
export const resultId = (job: SceneLotJob, slotKey: string): string => `${job.job_id}|${slotKey}`

export const slotOutcome = ({ outcome_rank: rank }: LotSlot) =>
  rank === null || rank === undefined ? null : TEST_RESULT_EDGE_CONFIG[rank]?.handleId ?? null

const isSameSlot = (candidate: LotSlot, slot: SlotIdentity) =>
  candidate.parent_node_id === slot.parentNodeId &&
  lotSlotChoiceKey(candidate) === slot.choiceKey &&
  slotOutcome(candidate) === slot.outcome

/** Le lot suivi, ou celui qui se lance, va-t-il encore écrire ou poser cette suite ? */
function lotWillWrite({ claims, handled }: LotRuntime, job: SceneLotJob | null, slot: SlotIdentity): boolean {
  for (const claim of claims) {
    if (claim.dialogueId === slot.dialogueId && claim.slots.some((candidate) => isSameSlot(candidate, slot))) return true
  }
  if (!job || job.dialogue_id !== slot.dialogueId) return false
  return job.slots.some((candidate) => {
    if (!isSameSlot(candidate, slot)) return false
    const result = job.results[candidate.key]
    // Payé, pas encore posé.
    if (result?.status === 'ok') return !result.applied && !handled.has(resultId(job, candidate.key))
    // Lot interrompu : seul l'appel déjà parti arrive encore.
    return lotPhase(job) === 'running' ? !result : job.busy === true && job.detail === candidate.key
  })
}

/** Raison de refuser une génération isolée de cette suite. */
export function slotRefusal(runtime: LotRuntime, job: SceneLotJob | null, slot: SlotIdentity): string | null {
  if (runtime.readingLotOf === slot.dialogueId) return LOT_READING_MESSAGE
  return lotWillWrite(runtime, job, slot) ? LOT_WILL_WRITE_MESSAGE : null
}

/** Refus d'emplacement qui ne valent plus. */
export function clearRefusals(message: string): void {
  const { blocked } = useWriteSlotStore.getState()
  const kept = Object.entries(blocked).filter(([, reason]) => reason !== message)
  if (kept.length < Object.keys(blocked).length) useWriteSlotStore.setState({ blocked: Object.fromEntries(kept) })
}

/** Résultats payés du lot : posés un à un dans la scène, ou gardés sans place, puis notés au serveur. */
import { acknowledgeSceneLotResults, type SceneLotJob } from '../../api/sceneLots'
import { lotSlotChoiceKey } from '../../utils/sceneLotModel'
import { useGraphStore } from '../graphStore'
import { useReceivedTextsStore, type UnplacedReason } from '../receivedTexts'
import { openDialogueId } from '../utils/dialogueOrigin'
import type { LotArrivalOutcome } from '../writeSlot/model'
import { useWriteSlotStore } from '../writeSlotStore'
import type { LotRuntime } from './runtime'
import { resultId, slotOutcome } from './slotGuard'

/** Texte payé du lot qui n'a plus de place : gardé avant d'être noté au serveur. */
function keepUnplaced(job: SceneLotJob, slotKey: string, reason: UnplacedReason): void {
  const result = job.results[slotKey]
  const node = result?.response?.node as { speaker?: unknown; title?: unknown; line?: unknown; choices?: unknown } | undefined
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  const choices = (Array.isArray(node?.choices) ? node.choices : [])
    .map((choice) => text((choice as { text?: unknown } | null)?.text))
    .filter((choice) => choice.trim())
  if (!text(node?.line).trim() && choices.length === 0) return
  useReceivedTextsStore.getState().keep({
    id: result?.call_id ?? resultId(job, slotKey),
    dialogueId: job.dialogue_id,
    reason,
    speaker: text(node?.speaker),
    title: text(node?.title),
    line: text(node?.line),
    choices,
    costUsd: result?.cost_usd ?? 0,
  })
}

async function placeResults({ versionKept, handled }: LotRuntime, job: SceneLotJob): Promise<void> {
  if (!versionKept.has(job.job_id)) {
    versionKept.set(job.job_id, Object.values(job.results).some((result) => result?.applied))
  }
  const acked: string[] = []
  for (const slot of job.slots) {
    const result = job.results[slot.key]
    const id = resultId(job, slot.key)
    if (result?.status !== 'ok' || !result.response || result.applied || handled.has(id)) continue
    let applied: LotArrivalOutcome
    try {
      applied = await useWriteSlotStore.getState().applyLotArrival({
        dialogueId: job.dialogue_id,
        parentNodeId: slot.parent_node_id,
        choiceKey: lotSlotChoiceKey(slot),
        outcome: slotOutcome(slot),
        response: result.response,
        costUsd: result.cost_usd ?? 0,
        callId: result.call_id ?? null,
        model: job.model_id ?? null,
        ...(versionKept.get(job.job_id) ? {} : { onFirstPose: () => void versionKept.set(job.job_id, true) }),
      })
    } catch (error) {
      // Scène changée pendant la pose : le résultat attend la réouverture.
      if (openDialogueId(useGraphStore.getState()) !== job.dialogue_id) break
      console.error('Lot : résultat non posé', slot.key, error)
      keepUnplaced(job, slot.key, 'request')
      handled.add(id)
      acked.push(slot.key)
      continue
    }
    // Autre dialogue ouvert : le résultat attend la réouverture.
    if (applied === 'closed') break
    if (applied === 'target') keepUnplaced(job, slot.key, 'target')
    handled.add(id)
    acked.push(slot.key)
  }
  if (acked.length === 0) return
  void acknowledgeSceneLotResults(job.job_id, acked).catch((error) => {
    console.error('Lot : accusé de pose non enregistré', error)
  })
}

/**
 * Pose, dans l'ordre du lot, les résultats `ok` pas encore traités (dialogue du lot ouvert), puis
 * les note au serveur (`applied`) : un résultat posé, déjà là ou sans cible ne revient jamais,
 * même rejeté ou annulé puis la scène rechargée.
 */
export function applyResults(runtime: LotRuntime, job: SceneLotJob): Promise<void> {
  runtime.applyChain = runtime.applyChain.then(() => placeResults(runtime, job))
  return runtime.applyChain
}

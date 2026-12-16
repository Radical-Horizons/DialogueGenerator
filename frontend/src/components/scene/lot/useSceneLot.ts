/**
 * Branchements du lot dans la scène (story 20.12 lot B) : ancre des portées `choice` / `node`
 * et lecture réactive du lot de la scène ouverte.
 */
import { useEffect, useMemo } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useScriptPath } from '../../../store/scriptPathStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import type { SceneLotJob } from '../../../api/sceneLots'
import { listOpenSlots, resolveScriptPath } from '../../../utils/scriptPath'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import type { SceneView } from '../shell/sceneRoute'
import { LOT_LABELS, lotOpenSlotKeys, lotPhase, lotSlotChoiceKey, type LotAnchor } from './sceneLotModel'

/**
 * Script (et Jouer) : la suite qui termine la lecture. Graphe : la carte sélectionnée et sa
 * première réponse ouverte (sans réponse ouverte : la réplique seule).
 */
export function useLotAnchor(sceneId: string | null, view: SceneView, enabled: boolean): void {
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  const graphNodes = useGraphStore((s) => s.nodes)
  const savedPath = useScriptPath(sceneId)

  const anchor = useMemo<LotAnchor | null>(() => {
    if (!enabled) return null
    if (view === 'graphe') {
      if (!selectedNodeId) return null
      const nodeId = parseTestNodeId(selectedNodeId, graphNodes)?.dialogueNodeId ?? selectedNodeId
      if (!graphNodes.some((node) => node.id === nodeId && node.type === 'dialogueNode')) return null
      const first = listOpenSlots(documentNodes).find((slot) => slot.parentNodeId === nodeId)
      return { parentNodeId: nodeId, choiceIndex: first ? first.choiceIndex : null }
    }
    const ending = resolveScriptPath(documentNodes, savedPath).ending
    if (ending.kind !== 'slot') return null
    return { parentNodeId: ending.parentNodeId, choiceIndex: ending.choiceIndex }
  }, [enabled, view, selectedNodeId, graphNodes, documentNodes, savedPath])

  useEffect(() => {
    useSceneLotStore.getState().setAnchor(anchor)
  }, [anchor])
}

/** Lot de la scène ouverte, ou `null` (aucun lot, ou lot d'une autre scène). */
export function useOpenSceneLot(): SceneLotJob | null {
  const job = useSceneLotStore((s) => s.job)
  const lotDialogue = useSceneLotStore((s) => s.dialogueId)
  const open = useGraphStore((s) => openDialogueId(s))
  return job && lotDialogue === open ? job : null
}

/** Répliques du lot encore À VALIDER dans le graphe. */
export function useLotPendingCount(job: SceneLotJob | null): number {
  const pendingIds = useGraphStore((s) => {
    const ids: string[] = []
    for (const node of s.nodes) if ((node.data as { status?: unknown } | undefined)?.status === 'pending') ids.push(node.id)
    return ids.join('|')
  })
  return useMemo(() => {
    if (!job || !pendingIds) return 0
    const pending = new Set(pendingIds.split('|'))
    return Object.values(job.results).filter((result) => {
      const id = (result.response?.node as { id?: unknown } | undefined)?.id
      return result.status === 'ok' && typeof id === 'string' && pending.has(id)
    }).length
  }, [job, pendingIds])
}

export interface LotResponseMark {
  label: string
  /** Seulement des répliques À VALIDER : la teinte « en attente ». */
  pendingOnly: boolean
  now: boolean
}

/**
 * Marques du lot sur les réponses d'une réplique (marquage actif) : « EN COURS » ou « DANS LE
 * LOT » tant qu'un emplacement de la réponse attend, puis « k À VALIDER ».
 */
export function useLotResponseMarks(nodeId: string): Map<number, LotResponseMark> {
  const job = useOpenSceneLot()
  const marksVisible = useSceneLotStore((s) => s.marksVisible)
  // Clés actuelles des réponses : un emplacement du lot désigne sa réponse par clé, jamais par index.
  const choiceKeys = useGraphStore((s) => currentChoiceKeys(s.nodes.find((node) => node.id === nodeId)).join('\u0000'))
  const pendingIds = useGraphStore((s) => {
    const ids: string[] = []
    for (const node of s.nodes) if ((node.data as { status?: unknown } | undefined)?.status === 'pending') ids.push(node.id)
    return ids.join('|')
  })
  return useMemo(() => {
    const marks = new Map<number, LotResponseMark>()
    if (!job || !marksVisible || lotPhase(job) === 'setup') return marks
    const running = lotPhase(job) === 'running'
    const pending = new Set(pendingIds ? pendingIds.split('|') : [])
    const keys = choiceKeys ? choiceKeys.split('\u0000') : []
    const byChoice = new Map<number, { inLot: boolean; now: boolean; pending: number }>()
    for (const slot of job.slots) {
      if (slot.parent_node_id !== nodeId) continue
      const index = keys.indexOf(lotSlotChoiceKey(slot))
      // Réponse partie : plus rien à marquer.
      if (index < 0) continue
      const entry = byChoice.get(index) ?? { inLot: false, now: false, pending: 0 }
      const result = job.results[slot.key]
      if (result?.status === 'ok') {
        const id = (result.response?.node as { id?: unknown } | undefined)?.id
        if (typeof id === 'string' && pending.has(id)) entry.pending += 1
      } else if (result?.status !== 'error' && result?.status !== 'skipped') {
        entry.inLot = true
        if (running && job.detail === slot.key) entry.now = true
      }
      byChoice.set(index, entry)
    }
    for (const [choiceIndex, entry] of byChoice) {
      const parts: string[] = []
      if (entry.now) parts.push(LOT_LABELS.markNow)
      else if (entry.inLot) parts.push(LOT_LABELS.markInLot)
      if (entry.pending > 0) parts.push(LOT_LABELS.markPending(entry.pending))
      if (parts.length === 0) continue
      marks.set(choiceIndex, { label: parts.join(' · '), pendingOnly: !entry.inLot && entry.pending > 0, now: entry.now })
    }
    return marks
  }, [job, marksVisible, pendingIds, nodeId, choiceKeys])
}


function currentChoiceKeys(node: { data?: unknown } | undefined): string[] {
  const choices = (node?.data as { choices?: unknown } | undefined)?.choices
  return Array.isArray(choices) ? choices.map((choice, i) => choiceKeyOf(choice, i)) : []
}

/** Clé d'emplacement (`parent|i|rang`) à l'index actuel de sa réponse ; `null` si la réponse est partie. */
function currentSlotKey(slot: SceneLotJob['slots'][number], nodes: Array<{ id: string; data?: unknown }>): string | null {
  const index = currentChoiceKeys(nodes.find((node) => node.id === slot.parent_node_id)).indexOf(lotSlotChoiceKey(slot))
  if (index < 0) return null
  return `${slot.parent_node_id}|${index}|${slot.outcome_rank ?? '-'}`
}

/** Marque de la suite qui termine la lecture, si elle est dans le lot. */
export function useLotSlotMark(slotKey: string | null): string | null {
  const job = useOpenSceneLot()
  const marksVisible = useSceneLotStore((s) => s.marksVisible)
  const nodes = useGraphStore((s) => s.nodes)
  if (!job || !marksVisible || !slotKey || lotPhase(job) === 'setup') return null
  const open = lotOpenSlotKeys(job)
  const slot = job.slots.find((entry) => open.has(entry.key) && currentSlotKey(entry, nodes) === slotKey)
  if (!slot) return null
  return lotPhase(job) === 'running' && job.detail === slot.key ? LOT_LABELS.markNow : LOT_LABELS.slotInLot
}

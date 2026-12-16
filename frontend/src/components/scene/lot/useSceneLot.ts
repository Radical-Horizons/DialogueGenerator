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
import type { SceneView } from '../shell/sceneRoute'
import { LOT_LABELS, lotOpenSlotKeys, lotPhase, type LotAnchor } from './sceneLotModel'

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
    const byChoice = new Map<number, { inLot: boolean; now: boolean; pending: number }>()
    for (const slot of job.slots) {
      if (slot.parent_node_id !== nodeId) continue
      const entry = byChoice.get(slot.choice_index) ?? { inLot: false, now: false, pending: 0 }
      const result = job.results[slot.key]
      if (result?.status === 'ok') {
        const id = (result.response?.node as { id?: unknown } | undefined)?.id
        if (typeof id === 'string' && pending.has(id)) entry.pending += 1
      } else if (result?.status !== 'error' && result?.status !== 'skipped') {
        entry.inLot = true
        if (running && job.detail === slot.key) entry.now = true
      }
      byChoice.set(slot.choice_index, entry)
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
  }, [job, marksVisible, pendingIds, nodeId])
}

/** Marque de la suite qui termine la lecture, si elle est dans le lot. */
export function useLotSlotMark(slotKey: string | null): string | null {
  const job = useOpenSceneLot()
  const marksVisible = useSceneLotStore((s) => s.marksVisible)
  if (!job || !marksVisible || !slotKey || lotPhase(job) === 'setup') return null
  if (!lotOpenSlotKeys(job).has(slotKey)) return null
  return lotPhase(job) === 'running' && job.detail === slotKey ? LOT_LABELS.markNow : LOT_LABELS.slotInLot
}

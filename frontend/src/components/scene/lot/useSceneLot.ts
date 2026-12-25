/**
 * Branchements du lot dans la scène (story 20.12 lot B) : ancre des portées `choice` / `node`
 * et lecture réactive du lot de la scène ouverte.
 */
import { useCallback, useEffect, useMemo } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { scriptPathReader, useScriptPathStore } from '../../../store/scriptPathStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import type { SceneLotJob } from '../../../api/sceneLots'
import { derivedSelector } from '../../../utils/reuseUnchanged'
import { listOpenSlots, resolveScriptPath, scriptCounters, type ScriptStep } from '../../../utils/scriptPath'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import type { SceneView } from '../../../utils/sceneRoute'
import { LOT_LABELS, lotOpenSlotKeys, lotPhase, lotSlotChoiceKey, type LotAnchor } from '../../../utils/sceneLotModel'

type GraphState = ReturnType<typeof useGraphStore.getState>

const NO_STEPS: ScriptStep[] = []

const documentNodesOf = (state: GraphState): unknown => (state.document as { nodes?: unknown } | null)?.nodes

/** Suites à écrire de la scène ouverte. */
export const selectOpenSlotCount = derivedSelector(documentNodesOf, (nodes) => scriptCounters(nodes).openSlots)

/** Carte sélectionnée et sa première réponse ouverte (sans réponse ouverte : la réplique seule). */
function selectedCardAnchor(state: GraphState): LotAnchor | null {
  const { selectedNodeId, nodes } = state
  if (!selectedNodeId) return null
  const nodeId = parseTestNodeId(selectedNodeId, nodes)?.dialogueNodeId ?? selectedNodeId
  if (!nodes.some((node) => node.id === nodeId && node.type === 'dialogueNode')) return null
  const first = listOpenSlots(documentNodesOf(state)).find((slot) => slot.parentNodeId === nodeId)
  return { parentNodeId: nodeId, choiceIndex: first ? first.choiceIndex : null }
}

/** Suite qui termine la lecture. */
function readingEndAnchor(state: GraphState, path: ScriptStep[]): LotAnchor | null {
  const { ending } = resolveScriptPath(documentNodesOf(state), path)
  return ending.kind === 'slot' ? { parentNodeId: ending.parentNodeId, choiceIndex: ending.choiceIndex } : null
}

/**
 * Tient l'ancre du lot : la fin de lecture en Script (et Jouer), la carte sélectionnée en Graphe.
 * Abonné hors rendu : l'enveloppe qui l'appelle ne se redessine ni à la frappe ni à la sélection.
 */
export function useLotAnchor(sceneId: string | null, view: SceneView, enabled: boolean): void {
  useEffect(() => {
    const { setAnchor } = useSceneLotStore.getState()
    if (!enabled) {
      setAnchor(null)
      return
    }
    const readPath = sceneId ? scriptPathReader(sceneId) : () => NO_STEPS
    let read: unknown[] = []
    const update = () => {
      const state = useGraphStore.getState()
      const path = readPath()
      // Le lot d'une autre scène repart sans ancre (`resumeForDialogue`) : il la reprend ici.
      const inputs = [state.document, state.nodes, state.selectedNodeId, path, useSceneLotStore.getState().dialogueId]
      if (read.length > 0 && inputs.every((input, i) => input === read[i])) return
      read = inputs
      setAnchor(view === 'graphe' ? selectedCardAnchor(state) : readingEndAnchor(state, path))
    }
    update()
    const stops = [useGraphStore, useScriptPathStore, useSceneLotStore].map((store) => store.subscribe(update))
    return () => stops.forEach((stop) => stop())
  }, [sceneId, view, enabled])
}

/** Lot de la scène ouverte, ou `null` (aucun lot, ou lot d'une autre scène) ; `read` faux : pas lu. */
export function useOpenSceneLot(read = true): SceneLotJob | null {
  const job = useSceneLotStore((s) => (read ? s.job : null))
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
      marks.set(choiceIndex, { label: parts.join(' · '), pendingOnly: !entry.inLot && entry.pending > 0 })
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
  return useGraphStore(
    useCallback(
      ({ nodes }: GraphState) => {
        if (!job || !marksVisible || !slotKey || lotPhase(job) === 'setup') return null
        const open = lotOpenSlotKeys(job)
        const slot = job.slots.find((entry) => open.has(entry.key) && currentSlotKey(entry, nodes) === slotKey)
        if (!slot) return null
        return lotPhase(job) === 'running' && job.detail === slot.key ? LOT_LABELS.markNow : LOT_LABELS.slotInLot
      },
      [job, marksVisible, slotKey],
    ),
  )
}

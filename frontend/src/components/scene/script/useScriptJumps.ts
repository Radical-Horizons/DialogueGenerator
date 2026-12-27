/**
 * TAB dans le Script : la réplique du lot À VALIDER suivante, sinon la suite vide suivante ; et la
 * même « Suite vide suivante » demandée par la palette.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useCommandPaletteStore } from '../../../store/commandPaletteStore'
import { useGraphStore } from '../../../store/graphStore'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import { lotReviewQueue, nodeStatusMap } from '../../../utils/sceneLotModel'
import { listOpenSlots, nextOpenSlot, scriptSlotKey, shortestScriptPaths } from '../../../utils/scriptPath'
import { useOpenSceneLot } from '../lot/useSceneLot'
import { isControlFocused, isModalOpen } from './scriptKeyboard'
import type { ScriptScroll } from './useScriptScroll'

interface ScriptJumpsOptions {
  sceneId: string
  nodes: unknown
  /** Suite vide sur laquelle finit la lecture (`endingSlotKey`). */
  currentSlotKey: string | null
  readOnly: boolean
  /** Un popover du Script est ouvert : TAB lui appartient. */
  suspended: boolean
  scroll: ScriptScroll
}

export interface ScriptJumps {
  slotSectionRef: RefObject<HTMLElement>
  /** Rang de la suite atteinte par TAB, tant que la lecture finit sur elle. */
  highlight: { rank: number; total: number } | null
  /** Des répliques du lot attendent : TAB mène à elles. */
  lotPending: boolean
  /** Au-delà des bouts de la chaîne d'un bloc (story 18.9), TAB garde son sens. */
  onChainBoundary: (backwards: boolean) => boolean
  /** Le chemin change autrement que par TAB : plus de rang à montrer. */
  forgetSlot: () => void
}

/** Répliques du lot À VALIDER que le Script sait atteindre, dans l'ordre du lot (jamais en lecture seule). */
function usePendingLot(nodes: unknown, readOnly: boolean) {
  const lotJob = useOpenSceneLot()
  const graphNodes = useGraphStore((s) => s.nodes)
  return useMemo(() => {
    if (readOnly || !lotJob) return { entries: [], paths: new Map() as ReturnType<typeof shortestScriptPaths> }
    const paths = shortestScriptPaths(nodes)
    const position = new Map(lotJob.slots.map((slot, i) => [slot.key, i]))
    const entries = lotReviewQueue(lotJob, nodeStatusMap(graphNodes), new Set())
      .filter((row) => row.status === 'pending' && paths.has(row.nodeId))
      .map((row) => ({ position: position.get(row.slot.key) ?? 0, nodeId: row.nodeId }))
    return { entries, paths }
  }, [readOnly, lotJob, graphNodes, nodes])
}

export function useScriptJumps({ sceneId, nodes, currentSlotKey, readOnly, suspended, scroll }: ScriptJumpsOptions): ScriptJumps {
  const setPath = useScriptPathStore((s) => s.setPath)
  const { showOnceRead, showSlot } = scroll

  const [tabTarget, setTabTarget] = useState<string | null>(null)
  const [focusSlot, setFocusSlot] = useState(0)
  const openSlots = useMemo(() => listOpenSlots(nodes), [nodes])
  const highlight = useMemo(() => {
    if (!tabTarget || tabTarget !== currentSlotKey) return null
    const index = openSlots.findIndex((slot) => scriptSlotKey(slot) === tabTarget)
    return index < 0 ? null : { rank: index + 1, total: openSlots.length }
  }, [tabTarget, currentSlotKey, openSlots])

  const jumpToSlot = (backwards: boolean): boolean => {
    const next = nextOpenSlot(openSlots, currentSlotKey, backwards)
    if (!next) return false
    setPath(sceneId, next.slot.steps)
    setTabTarget(scriptSlotKey(next.slot))
    setFocusSlot((count) => count + 1)
    return true
  }

  const { entries, paths } = usePendingLot(nodes, readOnly)
  // Curseur = rang dans l'ordre complet du lot : une réplique gardée ou rejetée ne le perd pas.
  const [lotPosition, setLotPosition] = useState<number | null>(null)
  const jumpToPending = (backwards: boolean): boolean => {
    const ordered = backwards ? [...entries].reverse() : entries
    const beyond = ordered.find(({ position }) =>
      lotPosition === null || (backwards ? position < lotPosition : position > lotPosition),
    )
    const target = beyond ?? ordered[0]
    setPath(sceneId, paths.get(target.nodeId) ?? [])
    setTabTarget(null)
    setLotPosition(target.position)
    showOnceRead(target.nodeId)
    return true
  }

  // Lus à la frappe : l'écouteur du document et les blocs gardent la même fonction d'un rendu à l'autre.
  const latest = useRef({ jumpToSlot, jump: jumpToSlot, suspended })
  latest.current = { jumpToSlot, jump: entries.length > 0 ? jumpToPending : jumpToSlot, suspended }

  const slotSectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!focusSlot) return
    const section = slotSectionRef.current
    if (!section) return
    showSlot()
    section.focus({ preventScroll: true })
  }, [focusSlot, showSlot])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented) return
      if (event.ctrlKey || event.altKey || event.metaKey) return
      if (latest.current.suspended || useCommandPaletteStore.getState().isOpen || isModalOpen()) return
      if (isControlFocused(document.activeElement)) return
      event.preventDefault()
      latest.current.jump(event.shiftKey)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  // Palette « Suite vide suivante », lot ou pas : une demande arrivée après le montage.
  const nextSlotRequests = useScriptPathStore((s) => s.nextSlotRequests)
  const servedRequests = useRef(nextSlotRequests)
  useEffect(() => {
    if (nextSlotRequests === servedRequests.current) return
    servedRequests.current = nextSlotRequests
    latest.current.jumpToSlot(false)
  }, [nextSlotRequests])

  const onChainBoundary = useCallback((backwards: boolean) => latest.current.jump(backwards), [])
  const forgetSlot = useCallback(() => setTabTarget(null), [])

  return { slotSectionRef, highlight, lotPending: entries.length > 0, onChainBoundary, forgetSlot }
}

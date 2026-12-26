/** Ce que le Script amène en vue : une réplique affichée, une réplique attendue, la suite en cours. */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import { scrollBehavior } from '../../../utils/appearance'
import { normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import type { ScriptReading } from '../../../utils/scriptPath'

function scrollIntoView(element: HTMLElement | null | undefined, block: ScrollLogicalPosition = 'start') {
  if (element && typeof element.scrollIntoView === 'function') {
    // Mouvement réduit (story 20.16) : défilement instantané.
    element.scrollIntoView({ block, behavior: scrollBehavior() })
  }
}

export interface ScriptScroll {
  slotRef: RefObject<HTMLDivElement>
  trackBlock: (nodeId: string, element: HTMLElement | null) => void
  showBlock: (nodeId: string) => void
  showSlot: (block?: ScrollLogicalPosition) => void
  /** La réplique vient en vue dès que la lecture l'affiche. */
  showOnceRead: (nodeId: string | null) => void
}

export function useScriptScroll(sceneId: string, reading: ScriptReading): ScriptScroll {
  const blocks = useRef(new Map<string, HTMLElement>())
  const slotRef = useRef<HTMLDivElement>(null)
  const [awaited, showOnceRead] = useState<string | null>(null)

  // Passage Graphe → Script : la réplique sélectionnée dans le graphe, amenée en vue.
  const scrollRequest = useScriptPathStore((s) => s.scrollRequest)
  useEffect(() => {
    if (!scrollRequest) return
    useScriptPathStore.getState().clearScrollRequest(scrollRequest.seq)
    // Une demande restée pour une autre scène est périmée : effacée, sans défilement.
    if (scrollRequest.sceneId === normalizeDialogueFilenameKey(sceneId)) showOnceRead(scrollRequest.nodeId)
  }, [scrollRequest, sceneId])
  useEffect(() => {
    if (!awaited) return
    const element = blocks.current.get(awaited)
    if (!element) return
    scrollIntoView(element)
    showOnceRead(null)
  }, [awaited, reading])

  const trackBlock = useCallback((nodeId: string, element: HTMLElement | null) => {
    if (element) blocks.current.set(nodeId, element)
    else blocks.current.delete(nodeId)
  }, [])
  const showBlock = useCallback((nodeId: string) => scrollIntoView(blocks.current.get(nodeId)), [])
  const showSlot = useCallback((block?: ScrollLogicalPosition) => scrollIntoView(slotRef.current, block), [])

  return { slotRef, trackBlock, showBlock, showSlot, showOnceRead }
}

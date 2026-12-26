/** Ce que l'auteur fait du chemin affiché : le suivre ailleurs, ou écrire la réplique où il finit. */
import { useCallback, useMemo } from 'react'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useScriptPathStore } from '../../../store/scriptPathStore'
import { writeContinuation, writeOpening } from '../../../store/writeSlot/documentWrites'
import type { WriteSlotTarget } from '../../../store/writeSlot/model'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { TEST_RESULT_EDGE_CONFIG } from '../../../utils/graphEdgeBuilders'
import { followStep, type ScriptOutcome, type ScriptReading } from '../../../utils/scriptPath'
import type { ScriptJumps } from './useScriptJumps'
import type { ScriptScroll } from './useScriptScroll'

interface ScriptWritingOptions {
  sceneId: string
  reading: ScriptReading
  /** Locuteur proposé pour la première réplique. */
  firstNpc: string
  scroll: ScriptScroll
  jumps: ScriptJumps
}

export function useScriptWriting({ sceneId, reading, firstNpc, scroll, jumps }: ScriptWritingOptions) {
  const setPath = useScriptPathStore((s) => s.setPath)
  const { steps, ending } = reading
  const { showOnceRead } = scroll
  const { forgetSlot } = jumps

  const follow = useCallback(
    (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => {
      forgetSlot()
      setPath(sceneId, followStep(steps, stepIndex, choiceIndex, outcome))
    },
    [steps, sceneId, setPath, forgetSlot],
  )

  // Le chemin affiché devient le chemin gardé : la réplique écrite ou reçue s'y affiche.
  const keepShownPath = useCallback(() => {
    setPath(sceneId, steps)
    forgetSlot()
  }, [steps, sceneId, setPath, forgetSlot])

  const write = useCallback(() => {
    if (ending.kind !== 'slot') return
    keepShownPath()
    const id = writeContinuation(ending)
    showOnceRead(id)
    // La réplique créée s'écrit dans son bloc, curseur en fin (story 18.5b).
    if (id) useGraphViewStore.getState().requestNodeEdit(id)
  }, [ending, keepShownPath, showOnceRead])

  const writeFirst = useCallback(() => {
    const id = writeOpening(firstNpc)
    useWriteSlotStore.getState().forgetReply(id)
    showOnceRead(id)
    useGraphViewStore.getState().requestNodeEdit(id)
  }, [firstNpc, showOnceRead])

  // Même emplacement que dans le Graphe : l'issue s'y nomme par son port.
  const endingTarget = useMemo<WriteSlotTarget | null>(
    () =>
      ending.kind === 'slot'
        ? {
            parentNodeId: ending.parentNodeId,
            choiceIndex: ending.choiceIndex,
            outcome: ending.outcome === null ? null : TEST_RESULT_EDGE_CONFIG[ending.outcome].handleId,
            speaker: ending.speaker,
          }
        : null,
    [ending],
  )

  return { follow, keepShownPath, write, writeFirst, endingTarget }
}

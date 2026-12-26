/**
 * Bloc que le mode Focus laisse à pleine lumière : le bloc désigné (clic, focus clavier, sélection,
 * emplacement ouvert) ; à défaut, la suite vide en cours, sinon la dernière réplique lue.
 */
import { useCallback, useEffect, useRef } from 'react'
import type { ScriptReading } from '../../../utils/scriptPath'
import { FOCUS_SLOT_BLOCK, useSceneFocusStore } from '../shell/useSceneFocus'
import type { ScriptScroll } from './useScriptScroll'

/** Bloc du Script qui contient `target` : id de réplique, la suite en cours, ou rien. */
function blockOf(target: EventTarget | null, slot: HTMLElement | null): string | null {
  if (!(target instanceof Element)) return null
  if (slot?.contains(target)) return FOCUS_SLOT_BLOCK
  return target.closest('[data-block]')?.getAttribute('data-block') ?? null
}

function litBlock({ blocks, ending }: ScriptReading, chosen: string | null): string | null {
  const onSlot = ending.kind === 'slot'
  const stillShown = chosen === FOCUS_SLOT_BLOCK ? onSlot : blocks.some((block) => block.node.id === chosen)
  if (chosen !== null && stillShown) return chosen
  return onSlot ? FOCUS_SLOT_BLOCK : (blocks[blocks.length - 1]?.node.id ?? null)
}

export function useScriptFocusBlock(active: boolean, reading: ScriptReading, { slotRef, showSlot }: ScriptScroll) {
  const chosen = useSceneFocusStore((s) => s.block)
  const markFocusBlock = useCallback(
    (target: EventTarget | null) => {
      if (!active) return
      const block = blockOf(target, slotRef.current)
      if (block) useSceneFocusStore.getState().setBlock(block)
    },
    [active, slotRef],
  )

  // Entrer en Focus amène la suite en cours au milieu, comme le board.
  const wasActive = useRef(active)
  useEffect(() => {
    const entered = active && !wasActive.current
    wasActive.current = active
    if (entered && useSceneFocusStore.getState().block === null) showSlot('center')
  }, [active, showSlot])

  return { focusBlock: active ? litBlock(reading, chosen) : null, markFocusBlock }
}

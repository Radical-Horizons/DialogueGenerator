/** Fil du Script à sa place : aside à partir de 1280 px, sinon « FIL ▾ » dans la barre de vue et son popover. */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { scriptCounters, type ScriptReading } from '../../../utils/scriptPath'
import { ThreadLotEntry } from '../lot/ThreadLotEntry'
import { ScriptThreadAside, ScriptThreadButton, ScriptThreadPopover } from './ScriptThread'
import { threadEntries } from './scriptThreadEntries'
import type { ScriptScroll } from './useScriptScroll'

interface ScriptThreadHostProps {
  nodes: unknown
  reading: ScriptReading
  scroll: ScriptScroll
  inline: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Emplacement de « FIL ▾ » dans la barre de vue. */
  buttonSlot: HTMLElement | null
  /** Des répliques du lot attendent : TAB mène à elles. */
  lotPending: boolean
  /** Absent sans droit au tiroir Lot. */
  onOpenLot?: () => void
}

export function ScriptThreadHost({
  nodes,
  reading,
  scroll,
  inline,
  open,
  onOpenChange,
  buttonSlot,
  lotPending,
  onOpenLot,
}: ScriptThreadHostProps) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { showBlock, showSlot } = scroll
  const entries = useMemo(() => threadEntries(reading, { showBlock, showSlot }), [reading, showBlock, showSlot])
  const counters = useMemo(() => scriptCounters(nodes), [nodes])
  const close = useCallback(() => onOpenChange(false), [onOpenChange])
  useEffect(() => {
    if (inline) onOpenChange(false)
  }, [inline, onOpenChange])

  const content = {
    entries,
    counters,
    lotEntry: onOpenLot ? <ThreadLotEntry onOpen={onOpenLot} /> : null,
    tabHint: lotPending ? LOT_LABELS.threadKeysPending : LOT_LABELS.threadKeysSlot,
  }
  if (inline) return <ScriptThreadAside {...content} />
  return (
    <>
      {buttonSlot &&
        createPortal(<ScriptThreadButton open={open} onToggle={() => onOpenChange(!open)} buttonRef={buttonRef} />, buttonSlot)}
      {open && <ScriptThreadPopover {...content} onClose={close} returnFocusRef={buttonRef} />}
    </>
  )
}

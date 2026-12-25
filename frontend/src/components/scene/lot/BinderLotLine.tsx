/**
 * Ligne LOT de la scène ouverte dans le classeur (story 20.12 lot B, board `Lot`).
 */
import { redesignAccent, redesignFont, redesignState } from '../../../theme/redesignTokens'
import { LOT_LABELS, lotPhase, okCount } from '../../../utils/sceneLotModel'
import { useLotPendingCount, useOpenSceneLot } from './useSceneLot'

export function BinderLotLine() {
  const job = useOpenSceneLot()
  const pending = useLotPendingCount(job)
  const phase = lotPhase(job)
  if (!job || phase === 'setup') return null
  const done = okCount(job)
  const label =
    phase === 'running'
      ? LOT_LABELS.binderRunning(done, job.total)
      : phase === 'interrupted'
        ? LOT_LABELS.binderInterrupted(done, job.total)
        : LOT_LABELS.binderDone(pending)
  const color = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.text
  return (
    <span
      data-testid="scene-binder-lot"
      style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.04em', color }}
    >
      {label}
    </span>
  )
}

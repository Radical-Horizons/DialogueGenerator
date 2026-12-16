/**
 * Segment LOT de la barre d'état (story 20.12 lot B, board `Lot`). Sans lot : « n SUITES À
 * ÉCRIRE · CTRL+MAJ+↵ », qui ouvre le tiroir. Avec un lot : avancement, « k RESTANTES » ou
 * « k À VALIDER », et INTERROMPRE / REPRENDRE. Sans tiroir (invité, téléphone, lecture seule) :
 * l'avancement d'un lot existant, en texte. Lot terminé avec des répliques À VALIDER : REVOIR
 * ouvre la revue en série (lot C).
 */
import { useMemo, type RefObject } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { redesignAccent, redesignHairline, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { scriptCounters } from '../../../utils/scriptPath'
import { statusBarButtonStyle } from '../shell/statusBarStyles'
import { LOT_DRAWER_ID } from './SceneLotDrawer'
import { LOT_LABELS, lotPhase, okCount, remainingCount } from './sceneLotModel'
import { useLotPendingCount, useOpenSceneLot } from './useSceneLot'

export interface SceneLotStatusProps {
  /** Le tiroir peut s'ouvrir (écrivain, ni téléphone ni lecture seule). */
  drawerAllowed: boolean
  buttonRef?: RefObject<HTMLButtonElement>
  /** Ferme les popovers et le tiroir Contexte avant d'ouvrir celui du lot. */
  onBeforeToggle?: () => void
}

const segmentButton = (open: boolean, color: string) => ({
  ...statusBarButtonStyle,
  height: 20,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  margin: '0 -9px',
  padding: '0 9px',
  borderRadius: 6,
  background: open ? redesignSurface.nodeHeader : 'transparent',
  color: open ? redesignText.strong : color,
})

const plainButton = (color: string) => ({
  ...statusBarButtonStyle,
  border: 'none',
  background: 'transparent',
  padding: 0,
  color,
  cursor: 'pointer',
})

export function SceneLotStatus({ drawerAllowed, buttonRef, onBeforeToggle }: SceneLotStatusProps) {
  const job = useOpenSceneLot()
  const drawerOpen = useSceneLotStore((s) => s.drawerOpen)
  const pending = useLotPendingCount(job)
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const openSlots = useMemo(() => scriptCounters(documentNodes).openSlots, [documentNodes])
  const phase = lotPhase(job)
  const open = drawerOpen && drawerAllowed

  const toggle = () => {
    if (!open) onBeforeToggle?.()
    useSceneLotStore.getState().toggleDrawer()
  }

  if (!job || phase === 'setup') {
    if (!drawerAllowed || openSlots === 0) return null
    return (
      <button
        ref={buttonRef}
        type="button"
        data-testid="scene-lot-entry"
        aria-expanded={open}
        aria-controls={LOT_DRAWER_ID}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+Shift+Enter"
        onClick={toggle}
        style={segmentButton(open, redesignText.muted)}
      >
        {LOT_LABELS.idleStatus(openSlots)}
        <span style={{ fontSize: '10px', color: redesignText.label }}>{LOT_LABELS.shortcut}</span>
        {open && <span aria-hidden="true" style={{ color: redesignText.muted }}>▸</span>}
      </button>
    )
  }

  const done = okCount(job)
  const rest = remainingCount(job)
  const label =
    phase === 'running'
      ? LOT_LABELS.statusRunning(done, job.total)
      : phase === 'interrupted'
        ? LOT_LABELS.statusInterrupted(done, job.total)
        : LOT_LABELS.statusDone(done, job.total)
  const dot = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base
  const color = phase === 'interrupted' ? redesignState.pending : redesignText.body
  const detail = phase === 'done' ? LOT_LABELS.statusPending(pending) : LOT_LABELS.statusRest(rest)
  const pct = job.total ? (done / job.total) * 100 : 0

  const content = (
    <>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: dot }} />
      {label}
      {phase === 'running' && (
        <span
          role="progressbar"
          aria-label={LOT_LABELS.progressAria}
          aria-valuemin={0}
          aria-valuemax={job.total}
          aria-valuenow={done}
          style={{ width: 64, height: 3, borderRadius: 2, background: redesignHairline.strong, display: 'flex', overflow: 'hidden' }}
        >
          <span style={{ width: `${pct.toFixed(1)}%`, background: redesignAccent.base }} />
        </span>
      )}
      <span style={{ color: redesignText.muted }}>{detail}</span>
    </>
  )

  return (
    <span data-testid="scene-lot-status" data-phase={phase} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      {drawerAllowed ? (
        <button
          ref={buttonRef}
          type="button"
          data-testid="scene-lot-toggle"
          aria-expanded={open}
          aria-controls={LOT_DRAWER_ID}
          aria-haspopup="dialog"
          aria-keyshortcuts="Control+Shift+Enter"
          onClick={toggle}
          style={segmentButton(open, color)}
        >
          {content}
        </button>
      ) : (
        <span style={{ display: 'flex', alignItems: 'center', gap: 9, color }}>{content}</span>
      )}
      {drawerAllowed && phase === 'running' && (
        <>
          <span aria-hidden="true" style={{ color: redesignText.label }}>·</span>
          <button
            type="button"
            data-testid="scene-lot-interrupt"
            onClick={() => void useSceneLotStore.getState().cancel()}
            style={plainButton(redesignText.body)}
          >
            {LOT_LABELS.statusInterrupt}
          </button>
        </>
      )}
      {drawerAllowed && phase === 'done' && pending > 0 && (
        <>
          <span aria-hidden="true" style={{ color: redesignText.label }}>·</span>
          <button
            type="button"
            data-testid="scene-lot-status-review"
            onClick={() => useSceneLotStore.getState().openReview()}
            style={plainButton(redesignText.strong)}
          >
            {LOT_LABELS.statusReview}
          </button>
        </>
      )}
      {drawerAllowed && phase === 'interrupted' && rest > 0 && (
        <>
          <span aria-hidden="true" style={{ color: redesignText.label }}>·</span>
          <button
            type="button"
            data-testid="scene-lot-resume"
            disabled={job.busy === true}
            onClick={() => void useSceneLotStore.getState().resume()}
            style={{ ...plainButton(redesignText.strong), opacity: job.busy ? 0.55 : 1 }}
          >
            {LOT_LABELS.statusResume}
          </button>
        </>
      )}
    </span>
  )
}

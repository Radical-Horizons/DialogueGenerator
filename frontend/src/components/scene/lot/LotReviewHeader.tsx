/** Haut de la revue : l'état du lot, puis la position, l'avancement et le retour au script. */
import { redesignAccent, redesignHairline, redesignState, redesignText } from '../../../theme/redesignTokens'
import type { SceneLotJob } from '../../../api/sceneLots'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { interruptionReason, LOT_LABELS, lotPhase, okCount, remainingCount, slotPath } from '../../../utils/sceneLotModel'
import { pad2 } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'
import { keyHint, linkButton } from './lotReviewStyles'
import type { LotReview } from './useLotReview'

export function LotReviewBanner({ job }: { job: SceneLotJob }) {
  const phase = lotPhase(job)
  const done = okCount(job)
  const rest = remainingCount(job)
  const lotColor = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base
  const bannerLabel =
    phase === 'running'
      ? `${LOT_LABELS.runningHeader} · ${done} / ${job.total}`
      : phase === 'interrupted'
        ? `${LOT_LABELS.interruptedHeader} · ${done} / ${job.total}`
        : `${LOT_LABELS.doneHeader} · ${done} / ${job.total}`
  const bannerText =
    phase === 'running'
      ? LOT_LABELS.bannerRunning
      : phase === 'interrupted'
        ? interruptionReason(job) + (rest > 0 ? LOT_LABELS.resumeLine(rest) : '')
        : LOT_LABELS.doneLine

  return (
    <div
      data-testid="lot-review-banner"
      style={{
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '9px 40px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
        background: phase === 'interrupted' ? redesignState.pendingTint : 'transparent',
      }}
    >
      <span aria-hidden="true" style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: lotColor }} />
      <span style={{ ...monoText(10, '0.06em'), flex: 'none', color: lotColor }}>{bannerLabel}</span>
      <span
        style={{
          minWidth: 0,
          fontSize: '12.5px',
          color: redesignText.secondary,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {bannerText}
      </span>
      <span style={{ flex: 1 }} />
      {phase === 'interrupted' && rest > 0 && (
        <button
          type="button"
          data-testid="lot-review-resume"
          disabled={job.busy === true}
          onClick={() => void useSceneLotStore.getState().resume()}
          style={{ ...linkButton, color: redesignText.body, opacity: job.busy ? 0.55 : 1 }}
        >
          {LOT_LABELS.bannerResume}
        </button>
      )}
    </div>
  )
}

export function LotReviewProgress({
  review: { queue, current, currentIndex, counts, titleOf },
  onClose,
}: {
  review: LotReview
  onClose: () => void
}) {
  const total = Math.max(1, queue.length)
  const reviewed = counts.kept + counts.rejected

  return (
    <div style={{ flex: 'none', padding: '11px 40px 5px' }}>
      <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 14 }}>
        <span style={{ ...monoText(10, '0.12em'), color: redesignText.label }}>{LOT_LABELS.reviewTitle}</span>
        <span data-testid="lot-review-position" style={{ ...monoText(11, '0.04em'), color: redesignText.strong }}>
          {current
            ? `${pad2(currentIndex + 1)} / ${pad2(queue.length)}`
            : `${pad2(queue.length)} / ${pad2(queue.length)}`}
        </span>
        <span
          role="img"
          aria-label={LOT_LABELS.reviewedAria(reviewed, queue.length)}
          style={{
            width: 64,
            height: 3,
            flex: 'none',
            borderRadius: 2,
            background: redesignHairline.strong,
            display: 'flex',
            overflow: 'hidden',
          }}
        >
          <span style={{ width: `${((counts.kept / total) * 100).toFixed(1)}%`, background: redesignState.ok }} />
          <span style={{ width: `${((counts.rejected / total) * 100).toFixed(1)}%`, background: redesignState.error }} />
        </span>
        <span
          data-testid="lot-review-path"
          style={{
            ...monoText(10, '0.06em'),
            minWidth: 0,
            color: redesignText.secondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {current ? slotPath(current.slot, titleOf) : ''}
        </span>
        <span style={{ flex: 1 }} />
        <button type="button" data-testid="lot-review-close" onClick={onClose} style={linkButton}>
          {LOT_LABELS.back}
          <span style={keyHint}>{LOT_LABELS.escape}</span>
        </button>
      </div>
    </div>
  )
}

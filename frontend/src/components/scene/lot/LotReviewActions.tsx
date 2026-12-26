/** Bas de la revue : garder, rejeter, réécrire, et le parcours de la file. */
import type { CSSProperties } from 'react'
import { theme } from '../../../theme'
import { redesignAccent, redesignDim, redesignHairline, redesignState, redesignText } from '../../../theme/redesignTokens'
import { LOT_LABELS, type LotReviewRow } from '../../../utils/sceneLotModel'
import { REWRITE_LABELS } from '../rewrite/rewriteLabels'
import { monoText } from '../script/scriptModel'
import { keyHint, outlineButton } from './lotReviewStyles'
import type { LotReview } from './useLotReview'

const dimmed = (off: boolean): CSSProperties => ({ opacity: off ? 0.55 : 1, cursor: off ? 'not-allowed' : 'pointer' })

export function LotReviewActions({
  current,
  review: { busy, error, keep, reject, move },
  onRewrite,
}: {
  current: LotReviewRow
  review: LotReview
  /** Absent quand la réécriture n'est pas proposée (téléphone). */
  onRewrite?: () => void
}) {
  const decided = busy || current.status !== 'pending'
  const rewriteOff = busy || current.status === 'rejected'
  return (
    <div style={{ flex: 'none', padding: '9px 40px', borderTop: `1px solid ${redesignHairline.standard}` }}>
      {error && (
        <p
          role="alert"
          data-testid="lot-review-error"
          style={{ maxWidth: 680, margin: '0 auto 9px', fontSize: '12px', color: redesignState.error }}
        >
          {error}
        </p>
      )}
      <div style={{ maxWidth: 680, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid="lot-review-keep"
          aria-keyshortcuts="G"
          disabled={decided}
          onClick={() => void keep()}
          style={{
            ...outlineButton,
            border: 'none',
            padding: '0 14px',
            background: redesignAccent.fill,
            color: theme.button.primary.color,
            fontSize: '13px',
            fontWeight: 600,
            ...dimmed(decided),
          }}
        >
          {LOT_LABELS.keep}
          <span style={{ ...monoText(10, '0.05em'), fontWeight: 400, opacity: redesignDim.onFill }}>G</span>
        </button>
        <button
          type="button"
          data-testid="lot-review-reject"
          aria-keyshortcuts="R"
          disabled={decided}
          onClick={() => void reject()}
          style={{ ...outlineButton, ...dimmed(decided) }}
        >
          {LOT_LABELS.reject}
          <span style={keyHint}>R</span>
        </button>
        {onRewrite && (
          <button
            type="button"
            data-testid="lot-review-rewrite"
            aria-keyshortcuts="Control+K"
            disabled={rewriteOff}
            // Garder la sélection du texte : sans elle, la réécriture prend toute la réplique.
            onMouseDown={(event) => event.preventDefault()}
            onClick={onRewrite}
            style={{ ...outlineButton, ...dimmed(rewriteOff) }}
          >
            {REWRITE_LABELS.reviewButton}
            <span style={keyHint}>CTRL+K</span>
          </button>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: '12px', color: redesignText.muted }}>{LOT_LABELS.correctHint}</span>
        <span aria-hidden="true" style={{ width: 1, height: 16, background: redesignHairline.strong }} />
        <button
          type="button"
          data-testid="lot-review-prev"
          aria-label={LOT_LABELS.prevAria}
          aria-keyshortcuts="K"
          onClick={() => move(-1)}
          style={{ ...outlineButton, ...monoText(10, '0.06em'), padding: '0 10px' }}
        >
          ‹ K
        </button>
        <button
          type="button"
          data-testid="lot-review-next"
          aria-label={LOT_LABELS.nextAria}
          aria-keyshortcuts="J"
          onClick={() => move(1)}
          style={{ ...outlineButton, ...monoText(10, '0.06em'), padding: '0 10px' }}
        >
          J ›
        </button>
      </div>
    </div>
  )
}

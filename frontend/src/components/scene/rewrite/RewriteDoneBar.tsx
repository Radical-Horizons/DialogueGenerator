/**
 * Pied d'une réécriture acceptée ou refusée (story 20.13, board `Reecrire`) : rappelle que
 * CTRL+Z défait le geste, et « Revoir la proposition » la réaffiche.
 */
import { useRewriteStore } from '../../../store/rewriteStore'
import { redesignControl, redesignFont, redesignText } from '../../../theme/redesignTokens'
import type { ActiveRewrite } from '../../../utils/rewriteModel'
import { rewriteFrameStyle } from './rewriteFrame'
import { REWRITE_LABELS } from './rewriteLabels'

export function RewriteDoneBar({ rewrite, margin }: { rewrite: ActiveRewrite; margin: string }) {
  const review = useRewriteStore((state) => state.review)
  return (
    <div
      role="status"
      data-testid="rewrite-done"
      className="nodrag nopan"
      onClick={(event) => event.stopPropagation()}
      style={{
        ...rewriteFrameStyle(margin),
        display: 'inline-flex',
        alignItems: 'center',
        gap: 14,
        height: 34,
        padding: '0 9px 0 14px',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        letterSpacing: '0.06em',
        color: redesignText.muted,
        whiteSpace: 'nowrap',
      }}
    >
      <span>{rewrite.status === 'accepted' ? REWRITE_LABELS.replaced : REWRITE_LABELS.refused}</span>
      <button
        type="button"
        onClick={review}
        style={{
          height: 24,
          display: 'flex',
          alignItems: 'center',
          padding: '0 9px',
          borderRadius: 6,
          border: `1px solid ${redesignControl.border}`,
          background: 'transparent',
          color: redesignText.body,
          fontFamily: redesignFont.sans,
          fontSize: '12px',
          letterSpacing: 0,
          cursor: 'pointer',
        }}
      >
        {REWRITE_LABELS.review}
      </button>
    </div>
  )
}

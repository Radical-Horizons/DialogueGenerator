/** Échec réessayable (story 11.3, board `Comprendre`) : la cause en phrase, le geste en bouton. Seule façon de proposer « Réessayer ». */
import type { CSSProperties, ReactNode } from 'react'
import { redesignFont, redesignState } from '../../theme/redesignTokens'

export const RETRY_LABEL = 'Réessayer'

export function RetryNotice({
  message,
  onRetry,
  busy = false,
  testId,
  style,
}: {
  message: ReactNode
  onRetry: () => void
  /** Réessai en cours : le bouton garde sa place et le focus. */
  busy?: boolean
  testId?: string
  style?: CSSProperties
}) {
  return (
    <div
      role="alert"
      data-testid={testId}
      style={{
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '9px 14px',
        fontFamily: redesignFont.sans,
        fontSize: '13px',
        lineHeight: 1.5,
        color: redesignState.error,
        ...style,
      }}
    >
      <span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>{message}</span>
      <button type="button" className="dg-retry-btn" aria-disabled={busy || undefined} onClick={() => !busy && onRetry()}>
        {RETRY_LABEL}
      </button>
    </div>
  )
}

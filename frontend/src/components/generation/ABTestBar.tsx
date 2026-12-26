import { theme } from '../../theme'
import { redesignAccent, redesignText } from '../../theme/redesignTokens'

/** Barre d'un score ou d'un coût, sous son libellé. */
export function ABTestBar({ percent, label }: { percent: number; label: string }) {
  return (
    <div data-testid="ab-test-score-bar" style={{ marginBottom: '0.4rem' }}>
      <div style={{ fontSize: '0.8rem', color: redesignText.secondary, marginBottom: 4 }}>
        {label}
      </div>
      <div
        style={{
          height: 8,
          backgroundColor: theme.background.secondary,
          borderRadius: 4,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${percent}%`,
            height: '100%',
            backgroundColor: redesignAccent.base,
          }}
        />
      </div>
    </div>
  )
}

import type { ReactNode } from 'react'
import { redesignAccent, redesignSpacing, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { templateMono } from './templateWindowStyles'

/** Barre d'une note ou d'un coût, sous son libellé et sa valeur. */
export function ABTestBar({ percent, label, value }: { percent: number; label: ReactNode; value: string }) {
  return (
    <div data-testid="ab-test-score-bar" style={{ marginBottom: redesignSpacing.sm }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: redesignSpacing.sm,
          marginBottom: redesignSpacing.xs,
          color: redesignText.secondary,
        }}
      >
        <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{label}</span>
        <span style={{ ...templateMono, flex: 'none', color: redesignText.strong }}>{value}</span>
      </div>
      <div style={{ height: 6, backgroundColor: redesignSurface.nodeHeader, borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${percent}%`, height: '100%', backgroundColor: redesignAccent.base }} />
      </div>
    </div>
  )
}

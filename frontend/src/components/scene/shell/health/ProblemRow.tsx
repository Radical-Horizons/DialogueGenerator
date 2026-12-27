import type { CSSProperties, ReactNode } from 'react'
import { redesignText } from '../../../../theme/redesignTokens'
import { healthMono, healthRow } from './healthStyles'

const oneLine: CSSProperties = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

/** Un problème : ce qui ne va pas, la réplique, le chemin qui y mène, et ses gestes à droite. */
export function ProblemRow({
  color,
  title,
  where,
  path,
  actions,
}: {
  color: string
  title: string
  where: string
  path: string
  actions: ReactNode
}) {
  return (
    <li data-testid="scene-health-problem" style={healthRow}>
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, borderRadius: 99, background: color, transform: 'translateY(-2px)' }}
      />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: '13px', lineHeight: 1.35, color: redesignText.strong }}>{title}</span>
        <span style={{ fontSize: '12px', color: redesignText.secondary, ...oneLine }}>{where}</span>
        {path && (
          <span data-testid="scene-health-path" style={{ ...healthMono, color: redesignText.muted, ...oneLine }}>
            {path}
          </span>
        )}
      </span>
      <span style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>{actions}</span>
    </li>
  )
}

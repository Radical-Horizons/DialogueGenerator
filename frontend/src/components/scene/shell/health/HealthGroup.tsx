import type { ReactNode } from 'react'
import { redesignFont, redesignHairline } from '../../../../theme/redesignTokens'

/** Un groupe du popover : ERREURS, AVERTISSEMENTS ou RELECTURE. */
export function HealthGroup({
  label,
  color,
  testId,
  children,
}: {
  label: string
  color: string
  testId?: string
  children: ReactNode
}) {
  return (
    <div data-testid={testId} style={{ borderTop: `1px solid ${redesignHairline.standard}`, padding: '9px 0 5px' }}>
      <span
        style={{
          display: 'block',
          padding: '0 14px 5px 20px',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.12em',
          color,
        }}
      >
        {label}
      </span>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{children}</ul>
    </div>
  )
}

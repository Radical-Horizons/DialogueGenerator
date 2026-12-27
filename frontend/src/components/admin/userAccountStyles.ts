import type { CSSProperties } from 'react'
import { theme } from '../../theme'

export const accountField: CSSProperties = {
  minHeight: 44,
  boxSizing: 'border-box',
  padding: '0.55rem 0.7rem',
  color: theme.input.color,
  background: theme.input.background,
  border: `1px solid ${theme.input.border}`,
  borderRadius: 4,
}

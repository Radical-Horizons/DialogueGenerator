import type { CSSProperties } from 'react'
import { theme } from '../../../theme'

export const vocabularyCard: CSSProperties = {
  padding: '1rem',
  border: `1px solid ${theme.border.primary}`,
  borderRadius: '8px',
  backgroundColor: theme.background.secondary,
}

export const vocabularyCardTitle: CSSProperties = { margin: '0 0 1rem 0', color: theme.text.primary }

/** Encadré d'information au pied d'une carte (statistiques, guides disponibles). */
export const vocabularyInfoBox: CSSProperties = {
  marginTop: '1rem',
  padding: '0.75rem',
  backgroundColor: theme.background.panel,
  borderRadius: '4px',
  fontSize: '0.9rem',
}

export const vocabularyInfoList: CSSProperties = { margin: '0.5rem 0', paddingLeft: '1.5rem' }

export const vocabularyToggle: CSSProperties = { width: '1.2rem', height: '1.2rem', cursor: 'pointer' }

export const vocabularyToggleLabel: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: '0.5rem',
  cursor: 'pointer',
}

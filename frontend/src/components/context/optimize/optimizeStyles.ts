import type { CSSProperties } from 'react'
import { theme } from '../../../theme'

/** Types de fiches qu'une optimisation peut réduire ou épingler. */
export const ENTITY_LABELS: Record<string, string> = {
  characters: 'Personnage',
  locations: 'Lieu',
  items: 'Objet',
  species: 'Espèce',
  communities: 'Communauté',
}

export const ruleLabel: CSSProperties = { display: 'block', marginBottom: 4, color: theme.text.secondary }

export const ruleField: CSSProperties = {
  padding: '0.25rem',
  borderRadius: 4,
  border: `1px solid ${theme.input.border}`,
  backgroundColor: theme.background.secondary,
  color: theme.text.primary,
}

/** Dimensions du bouton plein, à côté de `dg-btn-primary`. */
export const primaryButton: CSSProperties = { padding: '0.35rem 0.65rem', borderRadius: 6 }

export const secondaryButton: CSSProperties = {
  padding: '0.35rem 0.65rem',
  borderRadius: 4,
  border: `1px solid ${theme.border.primary}`,
  backgroundColor: theme.background.secondary,
  color: theme.text.primary,
  cursor: 'pointer',
}

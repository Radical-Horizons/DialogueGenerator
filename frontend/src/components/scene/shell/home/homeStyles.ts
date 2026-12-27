/** Styles partagés par les blocs de l'accueil des scènes. */
import type { CSSProperties } from 'react'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'

export const monoMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.05em',
  lineHeight: 1.6,
  color: redesignText.muted,
}

export const secondaryText: CSSProperties = {
  margin: 0,
  fontSize: '13.5px',
  lineHeight: 1.55,
  color: redesignText.secondary,
}

/** Marge de part et d'autre de l'Accueil, barres comprises. */
export const homeGutter = (compact: boolean): number => (compact ? 14 : 40)

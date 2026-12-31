/**
 * Style des entrées texte de la barre du graphe (écran 2e) : texte 12.5px sans bordure ni fond,
 * mais une zone de clic au minimum tactile (FR119).
 */
import type { CSSProperties } from 'react'
import { redesignAccent, redesignText } from '../../theme/redesignTokens'
import { graphToolbarChrome } from '../../theme/responsiveChrome'

export interface GraphToolbarTextEntryOptions {
  disabled?: boolean
  /** Entrée active (menu ouvert, recherche affichée…) → accent. */
  active?: boolean
}

export function graphToolbarTextEntryStyle({
  disabled = false,
  active = false,
}: GraphToolbarTextEntryOptions): CSSProperties {
  return {
    minWidth: graphToolbarChrome.touchMinPx,
    minHeight: graphToolbarChrome.touchMinPx,
    boxSizing: 'border-box',
    padding: '0 2px',
    border: 'none',
    background: 'none',
    fontSize: '12.5px',
    fontWeight: 400,
    color: disabled
      ? redesignText.label
      : active
        ? redesignAccent.base
        : redesignText.body,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: 1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    whiteSpace: 'nowrap',
  }
}

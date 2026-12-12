/** Styles partagés de l'écran Réglages (valeurs du board `Reglages`). */
import type { CSSProperties } from 'react'
import { redesignControl, redesignFont, redesignHairline, redesignRadius, redesignText } from '../../theme/redesignTokens'

export const settingsHairline = `1px solid ${redesignHairline.standard}`

export const settingsMonoLabel: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.12em',
  color: redesignText.label,
}

/** Contrôle bordé, fond transparent : l'écran n'a aucun bouton plein. */
export const settingsOutlineButton: CSSProperties = {
  minHeight: 32,
  padding: '0 14px',
  border: `1px solid ${redesignControl.border}`,
  borderRadius: redesignRadius.control,
  background: 'transparent',
  color: redesignText.row,
  fontFamily: 'inherit',
  fontSize: '13px',
  cursor: 'pointer',
}

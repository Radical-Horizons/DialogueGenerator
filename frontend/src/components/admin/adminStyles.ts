/** Styles des panneaux d'Administration : champs, cadres et tableaux aux tokens des écrans de la coque. */
import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import { redesignFont, redesignRadius, redesignState, redesignText } from '../../theme/redesignTokens'
import { settingsHairline, settingsMonoLabel, settingsOutlineButton } from '../settings/settingsStyles'

export const adminField: CSSProperties = {
  minHeight: TOUCH_TARGET_MIN_PX,
  boxSizing: 'border-box',
  padding: '9px 14px',
  color: theme.input.color,
  background: theme.input.background,
  border: `1px solid ${theme.input.border}`,
  borderRadius: redesignRadius.control,
  fontFamily: 'inherit',
  fontSize: '13px',
}

/** Champ chiffré (prix, tokens, date). */
export const adminNumberField: CSSProperties = { ...adminField, fontFamily: redesignFont.mono, fontSize: '12px' }

/** Libellé au-dessus de son champ. */
export const adminFieldLabel: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  margin: 0,
  minWidth: 0,
  fontSize: '13px',
  color: redesignText.secondary,
}

export const adminButton: CSSProperties = { ...settingsOutlineButton, minHeight: TOUCH_TARGET_MIN_PX }

export const adminPrimaryButton: CSSProperties = {
  minHeight: TOUCH_TARGET_MIN_PX,
  padding: '0 20px',
  borderRadius: redesignRadius.control,
  fontSize: '13px',
}

/** Bloc sous un filet, comme `SettingsBlock`. */
export const adminBlock: CSSProperties = { borderTop: settingsHairline, padding: '14px 0 20px' }

export const adminBlockTitle: CSSProperties = { ...settingsMonoLabel, margin: '0 0 14px', fontWeight: 400 }

export const adminError: CSSProperties = { margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: redesignState.error }

export const adminMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  letterSpacing: '0.04em',
  color: redesignText.muted,
}

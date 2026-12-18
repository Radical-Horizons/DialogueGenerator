/** Styles partagés du classeur, de son rail et de son tiroir (story 20.5, lot D). */
import type { CSSProperties } from 'react'
import { redesignControl, redesignText } from '../../../theme/redesignTokens'

/** Cible tactile sous 1024 px (README § 11). */
export const SCENE_TOUCH_TARGET_PX = 44
/** Écart minimal entre deux cibles tactiles voisines (story 20.18 lot B, Epic 18.10). */
export const SCENE_TOUCH_TARGET_GAP_PX = 8

export const binderIconButtonStyle = (size: number): CSSProperties => ({
  width: size,
  height: size,
  flex: 'none',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontSize: '15px',
  lineHeight: 1,
  cursor: 'pointer',
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: 'inherit',
})

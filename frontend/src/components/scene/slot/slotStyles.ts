/** Styles partagés par l'emplacement à écrire et les options d'une réplique (stories 20.11 B et C). */
import type { CSSProperties } from 'react'
import { redesignControl, redesignText } from '../../../theme/redesignTokens'
import { monoText } from '../script/scriptModel'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'

export const secondaryButton: CSSProperties = {
  height: 30,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '0 12px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: 'inherit',
  fontSize: '12.5px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Au téléphone (story 20.18 lot A) : la même chose, à 44 px de haut. */
export const phoneSecondaryButton: CSSProperties = { ...secondaryButton, height: SCENE_TOUCH_TARGET_PX, padding: '0 14px' }

/** Bouton secondaire de l'emplacement ou des options, à la hauteur de l'écran. */
export function secondaryButtonFor(phone: boolean): CSSProperties {
  return phone ? phoneSecondaryButton : secondaryButton
}

export const keyHint: CSSProperties = { ...monoText(10, '0.05em'), color: redesignText.label }

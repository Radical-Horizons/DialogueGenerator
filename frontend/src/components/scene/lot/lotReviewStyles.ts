/** Styles et états partagés par la revue d'un lot. */
import type { CSSProperties } from 'react'
import {
  redesignControl,
  redesignFont,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import type { LotReviewRow } from '../../../utils/sceneLotModel'
import { monoText } from '../script/scriptModel'

/** Dimensions d'un bouton de la revue ; le bouton plein (« Garder ») y ajoute `dg-btn-primary`. */
export const buttonBox: CSSProperties = {
  height: 34,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '0 12px',
  borderRadius: 6,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
}

export const outlineButton: CSSProperties = {
  ...buttonBox,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
}

export const linkButton: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
}

export const keyHint: CSSProperties = { ...monoText(10, '0.05em'), color: redesignText.label }

export function statusColor(status: LotReviewRow['status']): string {
  return status === 'accepted' ? redesignState.ok : status === 'rejected' ? redesignState.error : redesignState.pending
}

export function chipStyle(border: string, color: string, height = 20): CSSProperties {
  return {
    height,
    display: 'inline-flex',
    alignItems: 'center',
    padding: '0 7px',
    borderRadius: 99,
    border: `1px solid ${border}`,
    ...monoText(10, '0.06em'),
    color,
    whiteSpace: 'nowrap',
  }
}

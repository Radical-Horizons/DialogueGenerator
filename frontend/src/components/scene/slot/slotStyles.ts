/** Styles partagés par l'emplacement à écrire et les options d'une réplique (stories 20.11 B et C). */
import type { CSSProperties } from 'react'
import { redesignControl, redesignText } from '../../../theme/redesignTokens'
import { monoText } from '../script/scriptModel'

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

export const keyHint: CSSProperties = { ...monoText(10, '0.05em'), color: redesignText.label }

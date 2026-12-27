/** Styles partagés par le réglage et le suivi du tiroir Lot. */
import type { CSSProperties } from 'react'
import { redesignControl, redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { monoCaps } from '../shell/contextDrawerStyles'

export const dtStyle: CSSProperties = { ...monoCaps(10, '0.1em'), margin: 0 }

export const ddStyle = (color: string = redesignText.body): CSSProperties => ({
  margin: 0,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  letterSpacing: '0.04em',
  color,
})

/** Dimensions du bouton plein du tiroir, à côté de `dg-btn-primary`. */
export const fillButton: CSSProperties = {
  height: 38,
  marginTop: 5,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 14px',
  borderRadius: 6,
  fontFamily: redesignFont.sans,
  fontSize: '13.5px',
}

export const outlineButton: CSSProperties = {
  height: 30,
  padding: '0 12px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  cursor: 'pointer',
}

/** Pied du tiroir : estimation ou suivi, sous la partie qui défile. */
export const footerStyle: CSSProperties = {
  flex: 'none',
  borderTop: `1px solid ${redesignHairline.standard}`,
  padding: '14px 20px',
  display: 'flex',
  flexDirection: 'column',
  gap: 9,
}

export const figuresStyle: CSSProperties = {
  margin: 0,
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr)',
  alignItems: 'baseline',
  gap: '5px 14px',
}

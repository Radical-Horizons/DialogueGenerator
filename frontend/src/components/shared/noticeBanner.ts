/** Bandeau posé en bas au centre, au-dessus de la barre d'état : nouvelle version, session expirée. */
import type { CSSProperties } from 'react'
import { layer } from '../../theme/layers'
import { redesignFont, redesignHairline, redesignRadius, redesignSurface, redesignText } from '../../theme/redesignTokens'

export const noticeBannerStyle: CSSProperties = {
  position: 'fixed',
  bottom: 52,
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: layer.notice,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  maxWidth: 'calc(100vw - 24px)',
  boxSizing: 'border-box',
  paddingLeft: 14,
  border: `1px solid ${redesignHairline.strong}`,
  borderRadius: `${redesignRadius.node}px`,
  background: redesignSurface.nodeHeader,
  color: redesignText.strong,
  fontFamily: redesignFont.sans,
  fontSize: '13px',
}

export const noticeButtonStyle: CSSProperties = {
  minWidth: 44,
  minHeight: 44,
  padding: '0 10px',
  border: 'none',
  background: 'transparent',
  color: redesignText.secondary,
  font: 'inherit',
  cursor: 'pointer',
}

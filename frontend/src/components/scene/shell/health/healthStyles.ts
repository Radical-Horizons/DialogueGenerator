import type { CSSProperties } from 'react'
import { redesignControl, redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { popoverLinkStyle } from '../statusBarStyles'

/** Mention en capitales mono : chemin d'un problème, état d'une vérification, coût. */
export const healthMono: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.05em',
}

export const healthRow: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '6px minmax(0, 1fr) auto',
  columnGap: 9,
  alignItems: 'baseline',
  padding: '7px 14px 7px 20px',
}

/** Ce qui corrige, plus marqué que ce qui déplace (`popoverLinkStyle`). */
export const fixLink: CSSProperties = { ...popoverLinkStyle, color: redesignText.body }

export const footButton: CSSProperties = {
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
}

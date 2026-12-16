import type { CSSProperties } from 'react'
import { redesignHairline, redesignSurface } from '../../../theme/redesignTokens'

/** Cadre commun de la carte de consigne et du pied (board `Reecrire`). */
export const rewriteFrameStyle = (margin: string): CSSProperties => ({
  margin,
  background: redesignSurface.node,
  border: `1px solid ${redesignHairline.chip}`,
  borderRadius: 8,
})

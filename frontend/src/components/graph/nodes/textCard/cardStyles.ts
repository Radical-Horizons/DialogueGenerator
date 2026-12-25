import type { CSSProperties } from 'react'
import {
  redesignFont,
  redesignGraphEdge,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'

export const monoStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.secondary,
}

export const warningMonoStyle: CSSProperties = {
  ...monoStyle,
  fontStyle: 'normal',
  color: redesignState.pending,
}

export const portStyle = (color: string, dashed: boolean): CSSProperties => ({
  width: 10,
  height: 10,
  minWidth: 10,
  minHeight: 10,
  background: redesignSurface.canvas,
  border: `1.5px ${dashed ? 'dashed' : 'solid'} ${color}`,
  boxSizing: 'border-box',
})

export const NEUTRAL_PORT = redesignGraphEdge.port
/** Décalage des ports de sortie : centrés sur le bord de la carte (board `Graphe`). */
export const PORT_RIGHT_PX = -6
export const CHOICE_PADDING_RIGHT_PX = 18

export const hiddenPortStyle: CSSProperties = { opacity: 0, pointerEvents: 'none' }

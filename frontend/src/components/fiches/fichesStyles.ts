/** Styles partagés de l'écran « Fiches du GDD » (valeurs du board `Fiches`). */
import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { redesignFont, redesignHairline, redesignText } from '../../theme/redesignTokens'
import type { NotionStateTone } from './gddFichesModel'

export const fichesMonoLabel: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.12em',
  color: redesignText.label,
}

export const fichesSectionTitle: CSSProperties = {
  ...fichesMonoLabel,
  margin: '0 0 9px',
  fontWeight: 400,
  textTransform: 'uppercase',
}

export const fichesHairline = `1px solid ${redesignHairline.standard}`

/** Pastilles d'état Notion : implémentée (vert), à reprendre (ambre), le reste neutre. */
export function notionToneColor(tone: NotionStateTone): string {
  if (tone === 'ok') return theme.state.accepted.border
  if (tone === 'pending') return theme.state.pending.border
  return redesignText.label
}

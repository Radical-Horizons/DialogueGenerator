/** Styles partagés par la fiche de scène (board `Fiche`). */
import type { CSSProperties } from 'react'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'

export const SCENE_CATEGORY_LABELS: Record<string, string> = {
  characters: 'personnage',
  locations: 'lieu',
  items: 'objet',
  species: 'espèce',
  communities: 'communauté',
  dialogues_examples: 'exemple de dialogue',
  narrative_structures: 'structure narrative',
  chapters: 'chapitre',
  scenes: 'scène',
}

export const monoLabel: CSSProperties = {
  ...redesignMonoLabelStyle,
  fontSize: '10px',
  letterSpacing: '0.1em',
  color: redesignText.label,
  whiteSpace: 'nowrap',
}

/** Étiquette de rangée alignée (« TON », « PROFIL D'AUTEUR »). */
export const rowLabel: CSSProperties = { ...monoLabel, width: 120, flex: 'none' }

/** Dimensions d'un bouton de la scène ; le bouton plein y ajoute `dg-btn-primary`. */
export const buttonBox: CSSProperties = {
  minHeight: 28,
  padding: '0 10px',
  borderRadius: redesignRadius.control,
  fontSize: '12.5px',
  flex: 'none',
}

export const buttonStyle: CSSProperties = {
  ...buttonBox,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.secondary,
  fontFamily: 'inherit',
  cursor: 'pointer',
}

/**
 * Bouton plein que l'état de la scène ferme (budget atteint, fil occupé) : gris des boards `Etats`
 * et `Discussion`, au lieu du bleu pâli d'un bouton désactivé.
 */
export const closedPrimaryStyle: CSSProperties = {
  borderColor: redesignSurface.nodeHeader,
  backgroundColor: redesignSurface.nodeHeader,
  color: redesignText.muted,
}

export const fieldStyle: CSSProperties = {
  boxSizing: 'border-box',
  borderRadius: redesignRadius.control,
  border: `1px solid ${redesignControl.inputBorder}`,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: 'inherit',
  fontSize: '13px',
}

export const CHIP_PADDING_X = 9

export const chipStyle: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  minHeight: 28,
  boxSizing: 'border-box',
  padding: `0 ${CHIP_PADDING_X}px`,
  borderRadius: redesignRadius.chip,
  border: `1px solid ${redesignHairline.strong}`,
  fontSize: '13px',
  color: redesignText.body,
}

export const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: redesignSpacing.sm,
}

export const initialsStyle: CSSProperties = {
  width: 20,
  height: 20,
  flex: 'none',
  borderRadius: redesignRadius.chip,
  background: redesignSurface.nodeHeader,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
}

/** Texte sur une ligne, coupé par « … ». */
export const ellipsis: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
}

/** Libellé mono d'une puce du bandeau (« LIEU », « BRIEF », nom de la teinte). */
export const chipMono = (spacing: string): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: spacing,
  color: redesignText.label,
  flex: 'none',
})

/** Marge latérale du bandeau replié (board `Ambiance` : padding 18/40/14). */
export const SHEET_BAND_PADDING_X = 40

/**
 * Ce que partagent les puces et les popovers de mécaniques (story 20.9, lots A et B).
 */
import type { CSSProperties } from 'react'
import { redesignHairline, redesignText } from '../../../theme/redesignTokens'

/** Ancre du « + » au bout de la rangée. */
export const ADD_MECHANIC_ANCHOR = 'add'
export const ADD_MECHANIC_LABEL = 'Ajouter une mécanique'

/** Les rangées qui se déplient ; la clé d'une puce ouvre la sienne. */
export type MechanicRow = 'trait' | 'respect' | 'influence' | 'condition' | 'effects'

/** Rangée dépliée à l'ouverture selon la puce : un trait ouvre « Trait requis », etc. */
export function rowOfAnchor(anchor: string): MechanicRow | null {
  if (anchor.startsWith('trait-')) return 'trait'
  if (anchor === 'respect' || anchor === 'influence' || anchor === 'condition' || anchor === 'effects') return anchor
  return null
}

/**
 * Puce résumé de la vue technique (« Cond. … », « Effets … », story 20.9 lot B) : une ligne, coupée
 * d'une ellipse au bord de la réponse ; son titre donne le résumé entier.
 */
export const summaryChipStyle: CSSProperties = {
  display: 'inline-block',
  maxWidth: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  lineHeight: '22px',
  verticalAlign: 'middle',
}

/** « + » au bout de la rangée (board `Graphe`) : 24 px, rond, trait pointillé. */
export const addMechanicChipStyle: CSSProperties = {
  width: 24,
  height: 24,
  flex: 'none',
  padding: 0,
  borderRadius: 99,
  border: `1px dashed ${redesignHairline.dashed}`,
  background: 'transparent',
  color: redesignText.secondary,
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1,
}

/** Lien texte des rangées (« modifier », « + ajouter ») et du bouton « ÉCHAP ». */
export const mechanicsLinkButtonStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: 'inherit',
  fontSize: '11.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
}

/** Grille des rangées : libellé, résumé, lien ; l'éditeur déplié prend toute la largeur. */
export const mechanicsRowsStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '92px minmax(0, 1fr) auto',
  gap: '7px 9px',
  alignItems: 'baseline',
  fontSize: '12px',
}

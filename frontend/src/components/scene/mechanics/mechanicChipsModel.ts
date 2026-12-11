/**
 * Ce que partagent la rangée de puces et le popover de mécaniques d'une réponse (story 20.9 lot A).
 */
import type { CSSProperties } from 'react'
import { redesignText } from '../../../theme/redesignTokens'

/** Ancre du « + » au bout de la rangée. */
export const ADD_MECHANIC_ANCHOR = 'add'
export const ADD_MECHANIC_LABEL = 'Ajouter une mécanique'

/** Les rangées qui se déplient ; la clé d'une puce ouvre la sienne. */
export type MechanicRow = 'trait' | 'respect' | 'influence' | 'condition' | 'effects'

/** Rangée dépliée à l'ouverture selon la puce : un trait ouvre « Trait requis », etc. */
export function rowOfAnchor(anchor: string): MechanicRow | null {
  if (anchor.startsWith('trait-')) return 'trait'
  if (anchor === 'respect' || anchor === 'influence') return anchor
  return null
}


/** « + » au bout de la rangée (board `Graphe`) : 24 px, rond, trait pointillé. */
export const addMechanicChipStyle: CSSProperties = {
  width: 24,
  height: 24,
  flex: 'none',
  padding: 0,
  borderRadius: 99,
  border: '1px dashed rgba(255, 255, 255, 0.24)',
  background: 'transparent',
  color: redesignText.secondary,
  fontFamily: 'inherit',
  fontSize: '13px',
  lineHeight: 1,
}

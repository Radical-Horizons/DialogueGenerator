/**
 * Modèle de la marge des répliques du Script (story 20.20 lot A, board `Ambiance`) : géométrie de la
 * colonne et couleurs des pastilles d'initiales, partagées avec la fiche de scène.
 */
import { redesignSpeaker, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { entityInitials } from '../../../utils/entityInitials'
import { speakerKey } from '../../../utils/sceneDramatis'
import type { SceneSheet } from '../../../utils/sceneSheet'
import { speakerColor } from './scriptModel'

export const SCRIPT_MARGIN_WIDTH = 44
export const SCRIPT_MARGIN_GAP = 20
export const SCRIPT_MARGIN_COLUMNS = `${SCRIPT_MARGIN_WIDTH}px minmax(0, 1fr)`
/** Place prise par la marge à gauche du texte : la colonne de lecture s'élargit d'autant. */
export const SCRIPT_MARGIN_INSET = SCRIPT_MARGIN_WIDTH + SCRIPT_MARGIN_GAP

export interface ScriptMargin {
  initials: string
  background: string
  color: string
  ring: string
  /** Fiche GDD du locuteur (portrait du lot B) ; `null` pour un nom libre ou hors fiche. */
  entryId: string | null
}

/** Fiche GDD d'un locuteur, retrouvée dans la distribution de la fiche de scène (même `speakerKey`). */
export function speakerEntryId(speaker: string, sheet: Pick<SceneSheet, 'npcs' | 'pc'>): string | null {
  const key = speakerKey(speaker)
  if (!key) return null
  const ref = [...sheet.npcs, ...(sheet.pc ? [sheet.pc] : [])].find((item) => speakerKey(item.name) === key)
  return ref?.entryId ?? null
}

/**
 * Fond et texte d'une pastille d'initiales : la couleur du locuteur (deux premiers PNJ) avec les
 * initiales en `speaker.on`, sinon le fond relevé du PJ (boards `Main` et `Ambiance`).
 */
export function pastilleColors(color: string | null): { background: string; color: string } {
  return color ? { background: color, color: redesignSpeaker.on } : { background: redesignSurface.nodeHeader, color: redesignText.body }
}

/** La couleur grise des libellés ne porte pas d'initiales lisibles : elle passe au fond relevé. */
export function scriptMargin(speaker: string, color: string, ring: string, entryId: string | null = null): ScriptMargin {
  return {
    initials: entityInitials(speaker || '?'),
    ...pastilleColors(color === redesignText.label ? null : color),
    ring,
    entryId,
  }
}

/** Couleur du Script pour les deux premiers PNJ ; au-delà, le gris des libellés manquerait de contraste. */
export function chipColor(name: string, npcs: SceneSheet['npcs']): string | null {
  const color = speakerColor(name, npcs)
  return color === redesignText.label ? null : color
}

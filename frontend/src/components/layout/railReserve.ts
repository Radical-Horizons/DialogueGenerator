/**
 * Place réservée par la colonne centrale aux pilules de repli des panneaux latéraux.
 *
 * Les pilules sont posées en overlay (`position: absolute`) sur la colonne centrale. En
 * étroit et sur le graphe, aucune marge ne protège le contenu : sans réserve, la pilule
 * recouvrait le début de la colonne.
 */

/** Pilule de repli (« GDD », « Détails ») : 4 px d'écart + 24 px de pilule + 4 px d'air. */
export const RAIL_GUTTER_PX = 32

export interface RailReserveInput {
  /** Le panneau de ce côté est replié : une pilule s'affiche. */
  collapsed: boolean
  /** Colonne étroite ou écran graphe : aucune marge ne protège le contenu. */
  narrowOrGraph: boolean
}

/** Marge intérieure à donner à la colonne centrale de ce côté, ou `undefined`. */
export function centerColumnRailPadding({ collapsed, narrowOrGraph }: RailReserveInput): number | undefined {
  return collapsed && narrowOrGraph ? RAIL_GUTTER_PX : undefined
}

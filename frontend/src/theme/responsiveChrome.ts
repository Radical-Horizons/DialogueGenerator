/**
 * Densité et seuils du chrome. La bascule étroit / confortable d'un conteneur passe par
 * `useNarrowInlineSize` (`ResizeObserver`), pas par `@container` : même comportement à l'écran et sous
 * jsdom, où les container queries ne sont pas fiables.
 */

/** Sous cette largeur de canvas, ni carte ni boutons de zoom : le pincement fait le travail. */
export const GRAPH_CANVAS_COMFORT_MIN_WIDTH_PX = 640

/**
 * Vue « côte à côte » des options (écran 2b) : colonne des libellés de rangée, puis une
 * colonne par option. Sous `label + n × colonne`, la vue repasse en liste — une
 * réplique serif sur moins de ~22 caractères ne se compare plus, elle se déchiffre.
 */
export const OPTIONS_COLUMNS_LABEL_WIDTH_PX = 96
export const OPTIONS_COLUMN_MIN_WIDTH_PX = 190

/**
 * Tokens de base pour modales (titres, corps, légendes) — utilisés dans modules lourds.
 * Préfère une densité compacte même en “comfortable”.
 */
export const modalTypography = {
  comfortable: {
    titleFontRem: 1.05,
    subtitleFontRem: 0.82,
    bodyFontRem: 0.8125,
    smallFontRem: 0.75,
  },
  narrow: {
    titleFontRem: 0.95,
    subtitleFontRem: 0.78,
    bodyFontRem: 0.78,
    smallFontRem: 0.72,
  },
} as const

/** Barre et menus du graphe. */
export const graphToolbarChrome = {
  /** Minimum tactile (WCAG 2.5.5 / FR119). */
  touchMinPx: 44,
  chipFontSizeRem: 0.68,
  dropdownItemFontSizeRem: 0.84,
  dropdownItemPadding: '0.45rem 0.85rem',
} as const

/**
 * Variables CSS pour safe-area (story 17.4). Valeurs `env()` définies sur `:root` dans `App.css`
 * — les inline styles React + jsdom rejettent souvent `env()` directement.
 */
export const shellSafeAreaCssVars = {
  top: '--dg-shell-safe-top',
  right: '--dg-shell-safe-right',
  bottom: '--dg-shell-safe-bottom',
  left: '--dg-shell-safe-left',
} as const

/**
 * Typographie et densité du chrome segmenté (story 17.6 / FR118).
 * Seuil en px : sous cette largeur de *conteneur* (pas le viewport seul),
 * on applique le jeu « colonne étroite ».
 *
 * **Stratégie largeur conteneur (documentée)** : la bascule narrow / confortable
 * repose sur `useNarrowInlineSize` (`ResizeObserver` + mesure via `readLayoutWidthPx`),
 * pas sur des règles CSS `@container`, afin d’avoir le même comportement en runtime et
 * sous Vitest/jsdom (où les container queries et `cqw` sont peu fiables). Le rail
 * segmenté expose quand même `container-type: inline-size` sur le row pour une
 * évolution future en CSS pur si besoin.
 */
export const SEGMENTED_CHROME_COMFORT_MIN_WIDTH_PX = 480

export const segmentedTabTypography = {
  comfortable: {
    fontSizeRem: 0.9,
    buttonPadding: '0.21rem 0.62rem',
    rowGapRem: 0.2,
    rowPadding: '0.21rem 0.5rem',
    tabMinHeightPx: 42,
  },
  narrow: {
    /** Plancher lisibilité ≥ ~12px (`0.75rem` si root 16px) — un cran au-dessus pour le chrome plus haut. */
    fontSizeRem: 0.85,
    buttonPadding: '0.39rem 0.48rem',
    rowGapRem: 0.2,
    rowPadding: '0.48rem 0.42rem',
    /** FR119 : ≥ 44px ; +50 % vs densité précédente pour lisibilité des libellés. */
    tabMinHeightPx: 66,
  },
} as const

/**
 * Barre d’outils de l’éditeur de graphe : densité adaptative.
 * Se base sur une mesure de largeur du conteneur (pas le viewport).
 */
export const GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX = 640

/**
 * Rangée unique 46px de l'écran 2e : titre + compteurs + undo/redo + entrées texte
 * + santé + save calés à droite. Largeur intrinsèque mesurée ≈ 980px (août 2026) —
 * en dessous, la toolbar bascule sur le layout narrow empilé (aucune action perdue).
 */
export const GRAPH_TOOLBAR_SINGLE_ROW_MIN_WIDTH_PX = 980

/**
 * Vue « côte à côte » des options (écran 2b) : colonne des libellés de rangée, puis une
 * colonne par option. Sous `label + n × colonne`, la vue repasse en liste — une
 * réplique serif sur moins de ~22 caractères ne se compare plus, elle se déchiffre.
 */
export const OPTIONS_COLUMNS_LABEL_WIDTH_PX = 96
export const OPTIONS_COLUMN_MIN_WIDTH_PX = 190

export const generationPanelChrome = {
  comfortable: {
    containerPadding: '1.35rem',
    labelFontRem: 0.82,
    controlGapRem: 0.45,
    buttonPadding: '0.42rem 0.85rem',
    buttonFontRem: 0.8,
    selectTriggerMinHeightPx: 32,
    selectTriggerPadding: '0.42rem 0.55rem',
    selectTextFontRem: 0.8125,
    dropdownOptionPadding: '0.62rem 0.7rem',
    dropdownOptionFontRem: 0.82,
    cardPadding: '0.85rem',
  },
  narrow: {
    containerPadding: '0.6rem 0.7rem',
    labelFontRem: 0.75,
    controlGapRem: 0.32,
    buttonPadding: '0.32rem 0.5rem',
    buttonFontRem: 0.72,
    selectTriggerMinHeightPx: 28,
    selectTriggerPadding: '0.22rem 0.32rem',
    selectTextFontRem: 0.75,
    dropdownOptionPadding: '0.42rem 0.5rem',
    dropdownOptionFontRem: 0.78,
    cardPadding: '0.6rem',
  },
} as const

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

export const graphToolbarChrome = {
  comfortable: {
    containerPadding: '0.55rem 0.7rem',
    containerGapRem: 0.32,
    groupGapRem: 0.32,
    /** Conformité accessibilité (WCAG 2.5.5 / FR119) : 44 px en confortable. */
    touchMinPx: 44,
    buttonFontSizeRem: 0.84,
    buttonPadding: '0.35rem 0.65rem',
    chipFontSizeRem: 0.68,
    dropdownItemFontSizeRem: 0.84,
    dropdownItemPadding: '0.45rem 0.85rem',
  },
  narrow: {
    containerPadding: '0.28rem 0.38rem',
    containerGapRem: 0.18,
    groupGapRem: 0.18,
    touchMinPx: 44,
    /** Plancher lisibilité ≈ 12px si root 16px */
    buttonFontSizeRem: 0.75,
    /** Padding horizontal réduit, min 44px garanti par GRAPH_CHROME_TOUCH */
    buttonPadding: '0.08rem 0.22rem',
    chipFontSizeRem: 0.65,
    dropdownItemFontSizeRem: 0.78,
    dropdownItemPadding: '0.38rem 0.68rem',
  },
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

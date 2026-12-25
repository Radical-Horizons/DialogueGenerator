/**
 * Constantes de thème pour l'application (Nuit par défaut, Papier sous `data-theme`).
 *
 * Typographie responsive : `index.css` (base `html` + champs globaux), `theme/uiTypography.ts`
 * (échelle rem pour styles inline), `theme/responsiveChrome.ts` (onglets / panneaux / graphe).
 */

import { tokenRefs } from './theme/publishTokens'
import { nightTokens } from './theme/tokenValues'

/**
 * Chaque couleur renvoie à sa variable `--dg-ui-…` (story 20.16) : valeurs dans
 * `theme/tokenValues.ts` (`nightTokens.ui`, `paperTokens.ui`), le thème suit `data-theme`.
 * Là où la valeur sort du CSS (canvas, option d'export), passer par `resolveToken`.
 */
const ui = tokenRefs('ui', nightTokens.ui)

export const theme = {
  /**
   * Surfaces (refonte 2026).
   *
   * La maquette n'a **qu'un seul fond** pour tout l'écran : les colonnes ne sont
   * séparées que par un filet à 6 % d'opacité, jamais par un changement de teinte.
   * `secondary`, `panel` et `panelHeader` sont donc alignés sur `primary` ; ils
   * restent distincts par leur *nom* pour ne pas casser les 600+ usages et pour
   * garder la possibilité de réintroduire une élévation là où elle a du sens.
   *
   * **Écart assumé à la maquette** (décision produit, 2026-08-06) : l'échelle est
   * remontée d'un cran — fond `#17171b` au lieu du `#121214` de la maquette, qui
   * rendait l'app uniformément trop sombre à l'usage. Les quatre surfaces gardent
   * leurs écarts relatifs : remonter le seul fond l'aurait fait entrer en
   * collision avec les champs de saisie (`input.background`, exactement `#17171b`)
   * et les modales auraient cessé de se détacher.
   *
   * `tertiary` reste **en relief** : c'est la surface des menus, des en-têtes de
   * nœud et des îlots qui doivent se détacher. `elevated` sert aux modales, qui
   * ont besoin de contraste sur leur voile.
   */
  background: {
    primary: ui.backgroundPrimary,
    secondary: ui.backgroundSecondary,
    tertiary: ui.backgroundTertiary,
    panel: ui.backgroundPanel,
    panelHeader: ui.backgroundPanelHeader,
    /** Surface des modales — au-dessus du voile, pas dans le flux de la page. */
    elevated: ui.backgroundElevated,
  },
  /**
   * Bordures : la refonte ne connaît que des **filets**. `primary` vaut le filet
   * standard de la maquette (6 %), `secondary` le filet renforcé (9 %) des
   * séparations structurantes. Les contours de contrôle vivent dans `input.border`
   * et `button.*.border` (#2e2e36), pas ici.
   */
  border: {
    primary: ui.borderPrimary,
    secondary: ui.borderSecondary,
    focus: ui.borderFocus,
    handleRing: ui.borderHandleRing,
  },
  // Couleurs de texte
  text: {
    /** Texte par défaut de la page (celui d'`index.css`), aussi sur l'écran de chargement. */
    default: ui.textDefault,
    primary: ui.textPrimary,
    secondary: ui.textSecondary,
    tertiary: ui.textTertiary,
    onWarning: ui.textOnWarning,
  },
  // Couleurs de bouton
  button: {
    default: {
      // Contrôle secondaire de la maquette : fond transparent, contour #2e2e36.
      background: 'transparent',
      color: ui.buttonDefaultColor,
      border: ui.buttonDefaultBorder,
      hover: {
        border: ui.buttonDefaultHoverBorder,
      },
    },
    primary: {
      // Un seul bouton plein par écran. Un cran sous l'accent #4f7fff : c'est ce qui
      // porte le libellé blanc à 4,75:1 (AA). Les marques bleues gardent l'accent.
      background: ui.buttonPrimaryBackground,
      color: ui.buttonPrimaryColor,
      hover: {
        background: ui.buttonPrimaryHoverBackground,
      },
    },
    danger: {
      background: ui.buttonDangerBackground,
      color: ui.buttonDangerColor,
    },
    secondary: {
      background: 'transparent',
      color: ui.buttonSecondaryColor,
      border: ui.buttonSecondaryBorder,
    },
    selected: {
      background: ui.buttonSelectedBackground,
      color: ui.buttonSelectedColor,
    },
  },
  // Couleurs d'input
  input: {
    // Un cran au-dessus du fond de page, sinon le champ disparaît dedans.
    background: ui.inputBackground,
    // 3:1 contre le fond (WCAG 1.4.11) : un champ n'a que son cadre pour se signaler.
    border: ui.inputBorder,
    /** Champs des panneaux historiques (voir `ui.inputFiletBorder`). */
    filetBorder: ui.inputFiletBorder,
    color: ui.inputColor,
    focus: {
      border: ui.inputFocusBorder,
      outline: ui.inputFocusOutline,
    },
  },
  // Couleurs d'état
  state: {
    error: {
      background: ui.stateErrorBackground,
      color: ui.stateErrorColor,
      border: ui.stateErrorBorder,
    },
    success: {
      background: ui.stateSuccessBackground,
      color: ui.stateSuccessColor,
    },
    info: {
      background: ui.stateInfoBackground,
      color: ui.stateInfoColor,
    },
    warning: {
      background: ui.stateWarningBackground,
      color: ui.stateWarningColor,
      border: ui.stateWarningBorder,
    },
    /** Contradictions lore explicites (FR38) — distinct structure / complétude */
    lore: {
      background: ui.stateLoreBackground,
      color: ui.stateLoreColor,
      border: ui.stateLoreBorder,
    },
    selected: {
      background: ui.stateSelectedBackground,
    },
    hover: {
      background: ui.stateHoverBackground,
    },
    /** Bordure nœuds pending (générés, non validés) — Story 1.4 */
    pending: {
      border: ui.statePendingBorder,
    },
    /** Bordure nœuds accepted (validés) — Story 1.4 */
    accepted: {
      border: ui.stateAcceptedBorder,
    },
  },
  /** Élévation légère (cartes, accordéons) — mode sombre */
  shadow: {
    card: ui.shadowCard,
    cardInset: ui.shadowCardInset,
  },
} as const

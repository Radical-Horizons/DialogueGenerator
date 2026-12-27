/**
 * Publie les tokens en variables CSS (`--dg-<famille>-<clé>`) et construit les références
 * `var(--dg-…)` que lisent les composants.
 */
import { nightHighTokens, nightTokens, paperHighTokens, paperTokens } from './tokenValues'

type TokenValue = string | number

/** Familles de tokens : une valeur seule (`nodeShadow`) ou un groupe de clés. */
export type TokenSet = Record<string, TokenValue | Readonly<Record<string, TokenValue>>>

const STYLE_ID = 'dg-tokens'

const kebab = (name: string): string => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)

export function tokenVarName(family: string, key?: string): string {
  return ['--dg', family, key].filter((part) => part !== undefined).map(kebab).join('-')
}

/**
 * Un thème de plus = une entrée de plus, sous `:root[data-theme="…"]`. Nuit est le défaut.
 *
 * L'ordre compte : l'élevé de Nuit a la même spécificité que Papier, qui le recouvre en entier parce
 * qu'il vient après et porte toutes les clés à thème ; l'élevé de Papier l'emporte par ses deux attributs.
 */
const THEMES: Record<string, TokenSet> = {
  ':root': nightTokens,
  ':root[data-contrast="eleve"]': nightHighTokens,
  ':root[data-theme="papier"]': paperTokens,
  ':root[data-theme="papier"][data-contrast="eleve"]': paperHighTokens,
}

const REDUCED = [
  '  --dg-motion-fast: 0ms;',
  '  --dg-motion-base: 0ms;',
  '  --dg-motion-slow: 0ms;',
  '  scroll-behavior: auto !important;',
].join('\n')
const STILL = '  transition: none !important;\n  animation: none !important;\n  scroll-behavior: auto !important;'

/**
 * Mouvement réduit (story 20.16) : « Toujours réduire » (`data-motion="reduce"`), ou « Suivre le
 * système » (`data-motion="system"`) sous `prefers-reduced-motion`. Les `!important` de la feuille
 * l'emportent sur les styles en ligne : aucune transition ni animation, défilement instantané.
 */
export const MOTION_RULES = [
  `:root[data-motion="reduce"] {\n${REDUCED}\n}`,
  `:root[data-motion="reduce"] *, :root[data-motion="reduce"] *::before, :root[data-motion="reduce"] *::after {\n${STILL}\n}`,
  '@media (prefers-reduced-motion: reduce) {',
  `:root[data-motion="system"] {\n${REDUCED}\n}`,
  `:root[data-motion="system"] *, :root[data-motion="system"] *::before, :root[data-motion="system"] *::after {\n${STILL}\n}`,
  '}',
].join('\n')

/**
 * Densité (story 20.16, board `Reglages`) : interligne des répliques, espace autour des réponses
 * et des listes du Script. Taille et mesure sont posées en ligne sur `<html>` par le store
 * d'apparence (`--dg-reading-size`, `--dg-reading-measure`) ; leurs replis valent le défaut.
 */
export const DENSITY_RULES = [
  ':root {\n  --dg-reading-line: 1.6;\n  --dg-reading-row-pad: 11px;\n  --dg-reading-gap-sm: 11px;\n  --dg-reading-gap-md: 20px;\n}',
  ':root[data-density="compact"] {\n  --dg-reading-line: 1.5;\n  --dg-reading-row-pad: 6px;\n  --dg-reading-gap-sm: 7px;\n  --dg-reading-gap-md: 14px;\n}',
].join('\n')

/**
 * Couleurs forcées (story 14.3, thèmes de contraste de Windows). Le navigateur remplace fonds, textes et
 * bords et retire les ombres : se perdent la sélection dite par un fond ou un anneau d'ombre, les pastilles
 * d'état, et les fils du graphe (SVG, qu'il ne recolore pas). Les tokens qu'ils lisent passent aux couleurs
 * du système, une sélection et le focus prennent un contour.
 */
const FORCED_TOKENS: Record<string, string> = {
  ...Object.fromEntries(
    [
      ['focus', 'ring'],
      ['accent', 'base'],
      ['accent', 'light'],
      ['accent', 'text'],
      ['accent', 'fill'],
    ].map(([family, key]) => [tokenVarName(family, key), 'Highlight']),
  ),
  ...Object.fromEntries(
    [
      ...['neutral', 'port', 'portOpen'].map((key) => ['graphEdge', key]),
      ...['criticalFailure', 'failure', 'success', 'criticalSuccess'].map((key) => ['outcome', key]),
      ...['ok', 'okOnHeader', 'pending', 'pendingLine', 'error', 'criticalSuccess'].map((key) => ['state', key]),
      ...['first', 'second'].map((key) => ['speaker', key]),
      ...['default', 'strong'].map((key) => ['nodeBorder', key]),
      ...['strong', 'chip', 'keycap'].map((key) => ['hairline', key]),
      ['text', 'label'],
      ...Object.keys(nightTokens.ui)
        .filter((key) => /^state.*(Color|Border)$/.test(key))
        .map((key) => ['ui', key]),
      ...Object.keys(nightTokens.ambiance)
        .filter((key) => key.endsWith('Accent'))
        .map((key) => ['ambiance', key]),
    ].map(([family, key]) => [tokenVarName(family, key), 'CanvasText']),
  ),
  [tokenVarName('surface', 'canvasMask')]: 'transparent',
  ...Object.fromEntries(Object.keys(nightTokens.dim).map((key) => [tokenVarName('dim', key), '1'])),
}

export const FORCED_COLORS_RULES = [
  '@media (forced-colors: active) {',
  `:root {\n${Object.entries(FORCED_TOKENS)
    .map(([name, value]) => `  ${name}: ${value} !important;`)
    .join('\n')}\n}`,
  // Pastilles et jauges : un fond seul, que le navigateur effacerait.
  'span[aria-hidden="true"]:empty, [role="progressbar"] > span {\n  forced-color-adjust: none;\n}',
  // La page courante d'un fil d'Ariane n'est pas un choix : seuls les éléments actionnables sont cernés.
  'a[aria-current]:not([aria-current="false"]), button[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-checked="true"], [aria-pressed="true"], .react-flow__node.selected {\n  outline: 2px solid Highlight !important;\n  outline-offset: -2px !important;\n}',
  '.react-flow__node.selected {\n  outline-offset: 2px !important;\n}',
  '.react-flow__edge.selected .react-flow__edge-path {\n  stroke: Highlight !important;\n}',
  // Le focus passe après la sélection : trait plus épais et détaché, visible sur un élément déjà choisi.
  ':focus-visible:not([tabindex="-1"]), [data-chain-stop]:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, .react-flow__node:focus-visible {\n  outline: 3px solid CanvasText !important;\n  outline-offset: 2px !important;\n}',
  // Segments et options : leur groupe coupe ce qui dépasse, le trait passe à l'intérieur.
  '[role="radio"]:focus-visible, [role="tab"]:focus-visible, [role="option"]:focus-visible, button[aria-pressed]:focus-visible {\n  outline-offset: -3px !important;\n}',
  '}',
].join('\n')

export function tokenRef(family: string, key?: string): string {
  return `var(${tokenVarName(family, key)})`
}

/** Mêmes clés que les valeurs, chacune renvoyant à sa variable. */
export function tokenRefs<T extends object>(family: string, values: T): { readonly [K in keyof T]: string } {
  return Object.fromEntries(
    Object.keys(values).map((key) => [key, tokenRef(family, key)]),
  ) as { readonly [K in keyof T]: string }
}

const declaration = (name: string, value: TokenValue): string =>
  `  ${name}: ${typeof value === 'number' ? `${value}px` : value};`

export function buildTokenSheet(themes: Record<string, TokenSet> = THEMES): string {
  const sheet = Object.entries(themes)
    .map(([selector, tokens]) => {
      const lines = Object.entries(tokens).flatMap(([family, entry]) =>
        typeof entry === 'object'
          ? Object.entries(entry).map(([key, value]) => declaration(tokenVarName(family, key), value))
          : [declaration(tokenVarName(family), entry)],
      )
      return `${selector} {\n${lines.join('\n')}\n}`
    })
    .join('\n')
  return themes === THEMES ? `${sheet}\n${DENSITY_RULES}\n${MOTION_RULES}\n${FORCED_COLORS_RULES}` : sheet
}

type TokenDocument = Document & { dgTokenSheet?: CSSStyleSheet }

/**
 * Publie la feuille des tokens ; un second appel (HMR, tests) la réécrit sans la doubler.
 *
 * Feuille « adoptée », absente de `document.styleSheets` : à l'export d'image, html-to-image
 * écrit les polices distantes dans la première feuille en ligne. Une `<style>` en tête de
 * page changerait les polices de l'export et grossirait à chaque fois. Elle ne sert que de
 * repli là où les feuilles adoptées n'existent pas (Safari < 16.4, jsdom).
 *
 * Une feuille adoptée passe après celles du document dans la cascade : à spécificité égale,
 * un `:root { --dg-… }` écrit dans un fichier CSS perd.
 */
export function publishTokens(): void {
  const css = buildTokenSheet()
  const doc: TokenDocument = document
  if (doc.adoptedStyleSheets) {
    const sheet = (doc.dgTokenSheet ??= new CSSStyleSheet())
    sheet.replaceSync(css)
    if (!doc.adoptedStyleSheets.includes(sheet)) {
      doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, sheet]
    }
    return
  }
  let style = document.getElementById(STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = css
}

/**
 * Valeur en cours d'une référence `var(--dg-…)`, là seulement où elle sort du CSS (option
 * `backgroundColor` de l'export d'image). Dans l'image même, les `var()` restent valables :
 * html-to-image recopie les variables sur les éléments clonés, et les traits SVG des liens en
 * dépendent. Toute autre chaîne est rendue telle quelle.
 */
export function resolveToken(reference: string): string {
  const name = /^var\((--[\w-]+)\)$/.exec(reference)?.[1]
  if (!name) return reference
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

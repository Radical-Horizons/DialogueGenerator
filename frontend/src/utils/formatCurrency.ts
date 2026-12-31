/**
 * Formatage des nombres affichés — charte du design system : **fr-FR**, symbole après le
 * montant, virgule décimale, séparateur de milliers tel qu'`Intl` le produit (U+202F), et
 * rendu en `redesignFont.mono` côté appelant.
 *
 * Tout montant s'affiche en euros. Les fournisseurs facturent en dollars : un champ `_usd` ou `costUsd`
 * et les coûts de l'historique d'usage (`estimated_cost`, `total_cost`, `cost`) passent par
 * `formatUsdCost`. Budget, quotas et champs `_eur` sont déjà en euros.
 */

/** Même valeur que `services/llm_cost_estimation.py`, qui en donne la source (test côté serveur). */
export const USD_TO_EUR_RATE = 0.934

export interface FormatCurrencyOptions {
  minimumFractionDigits?: number
  maximumFractionDigits?: number
  /** Préfixe « ≈ » : le montant est une estimation, pas une dépense constatée. */
  approx?: boolean
}

/** Rendu d'une valeur absente ou non numérique. */
export const EMPTY_NUMBER = '—'

const LOCALE = 'fr-FR'
const APPROX_PREFIX = '≈ '

function isDisplayable(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** `-0` s'affiche « -0,00 » : la somme avec 0 le ramène à `+0`. */
function withoutNegativeZero(value: number): number {
  return value + 0
}

/**
 * Montant en euros : « 0,18 € », « 1 234,50 € », « ≈ 0,0042 € ».
 */
export function formatCurrency(
  value: number | null | undefined,
  options: FormatCurrencyOptions = {}
): string {
  if (!isDisplayable(value)) return EMPTY_NUMBER
  const { maximumFractionDigits, approx = false } = options
  // Un maximum seul sous le minimum par défaut de l'euro (2) lève une RangeError
  // sur les moteurs antérieurs à ES2023.
  const minimumFractionDigits =
    options.minimumFractionDigits ??
    (maximumFractionDigits !== undefined ? Math.min(2, maximumFractionDigits) : undefined)
  const formatted = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits,
    maximumFractionDigits,
  }).format(withoutNegativeZero(value))
  return approx ? `${APPROX_PREFIX}${formatted}` : formatted
}

/**
 * Coût d'un dialogue, d'un nœud ou d'un budget : deux décimales, sauf sous le centime où
 * deux décimales écriraient « 0,00 » — on garde alors deux chiffres significatifs
 * (« 0,0042 € », « 0,00077 € »).
 */
export function formatCost(
  value: number | null | undefined,
  options: Pick<FormatCurrencyOptions, 'approx'> = {}
): string {
  if (!isDisplayable(value)) return EMPTY_NUMBER
  const magnitude = Math.abs(value)
  if (magnitude === 0 || magnitude >= 0.01) return formatCurrency(value, options)
  const formatted = new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: 'EUR',
    maximumSignificantDigits: 2,
  }).format(value)
  return options.approx ? `${APPROX_PREFIX}${formatted}` : formatted
}

/** `formatCost` d'un montant facturé en dollars. */
export function formatUsdCost(usd: number | null | undefined): string {
  return formatCost(isDisplayable(usd) ? usd * USD_TO_EUR_RATE : usd)
}

/**
 * Coût d'un appel ou d'un nœud dans une liste de logs : quatre décimales fixes pour que la
 * colonne s'aligne, six sous 0,0001 où quatre écriraient « 0,0000 ».
 */
export function formatCostDetail(value: number | null | undefined): string {
  if (!isDisplayable(value)) return EMPTY_NUMBER
  const digits = value !== 0 && Math.abs(value) < 0.0001 ? 6 : 4
  return formatCurrency(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** Nombre entier (tokens, compteurs) : « 1 234 ». */
export function formatNumber(value: number | null | undefined): string {
  if (!isDisplayable(value)) return EMPTY_NUMBER
  return new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(withoutNegativeZero(value))
}

/** Pourcentage **déjà exprimé sur 100** (82.3, pas 0.823) : « 82,3 % ». */
export function formatPercent(percentage: number | null | undefined, fractionDigits = 1): string {
  if (!isDisplayable(percentage)) return EMPTY_NUMBER
  return new Intl.NumberFormat(LOCALE, {
    style: 'percent',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(withoutNegativeZero(percentage) / 100)
}

/**
 * Durée en millisecondes : « 850 ms » sous la seconde, « 21,2 s » au-delà.
 * `fractionDigits` règle la précision des secondes.
 */
export function formatDurationMs(ms: number | null | undefined, fractionDigits = 1): string {
  if (!isDisplayable(ms)) return EMPTY_NUMBER
  const roundedMs = Math.round(ms)
  if (Math.abs(roundedMs) < 1000) {
    return new Intl.NumberFormat(LOCALE, {
      style: 'unit',
      unit: 'millisecond',
      maximumFractionDigits: 0,
    }).format(withoutNegativeZero(roundedMs))
  }
  return new Intl.NumberFormat(LOCALE, {
    style: 'unit',
    unit: 'second',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(ms / 1000)
}

/** Montant à deux décimales, sans symbole : « 0,18 ». */
export function formatEuros(value: number): string {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

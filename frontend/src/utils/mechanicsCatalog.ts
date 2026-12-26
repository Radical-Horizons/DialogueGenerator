/**
 * Mécanique tirée des catalogues (story 20.19, R21) : une saisie de trait, de caractéristique, de
 * compétence ou de flag se résout contre le catalogue Unity (`data/UnityData/*.csv`). Connue, elle
 * s'écrit sous sa forme du catalogue (« empathique » ⇒ `Empathique`, alias « Loyal » ⇒ `Loyale`) ;
 * inconnue, elle n'est pas écrite et la suggestion la plus proche est proposée.
 *
 * Résolveurs purs : le chargement des catalogues vit dans les hooks (`useTraitCatalog`,
 * `useSkillCheckCatalog`, `useFlagCatalog`). Un catalogue vide compte comme injoignable : saisie
 * libre, jamais un champ où rien ne passe.
 */
import type { SkillCheckCatalogEntry } from '../types/skillCheckCatalog'
import type { TraitCatalogEntry } from '../types/traitCatalog'
import { rankFuzzyOptions } from './fuzzyMatch'
import { comparableText } from './textFolding'

export type CatalogKind = 'trait' | 'attribute' | 'skill' | 'flag'

export type CatalogResolution =
  | { known: true; value: string }
  | {
      known: false
      /** Valeur du catalogue la plus proche, telle qu'elle s'écrirait ; `null` si rien n'approche. */
      suggestion: string | null
      /** La saisie commence encore une valeur du catalogue : l'auteur est peut-être en train de la taper. */
      prefix: boolean
    }

/** Une valeur du catalogue et tous les noms qui la désignent (libellé, id, alias). */
interface CatalogName {
  value: string
  names: string[]
}

const compact = (text: string) => comparableText(text).replace(/\s+/g, '')

/** Distance d'édition (Damerau, transpositions adjacentes) entre deux chaînes normalisées. */
function editDistance(a: string, b: string): number {
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

/**
 * Suggestion : d'abord le classement des listes (`rankFuzzyOptions` : début, inclusion), sinon la
 * faute de frappe la plus proche (« Empatique » ⇒ « Empathique », qu'aucune inclusion ne trouve).
 */
function suggest(raw: string, entries: CatalogName[]): string | null {
  const options = entries.flatMap((entry) => entry.names.map((name) => ({ id: name, label: name, value: entry.value })))
  const ranked = rankFuzzyOptions(options, raw, 1)
  if (ranked[0] && ranked[0].score >= 20) return ranked[0].value
  const query = compact(raw)
  if (!query) return null
  let best: { value: string; distance: number } | null = null
  for (const option of options) {
    const distance = editDistance(query, compact(option.id))
    if (!best || distance < best.distance) best = { value: option.value, distance }
  }
  const tolerance = Math.max(2, Math.ceil(query.length / 3))
  return best && best.distance <= tolerance ? best.value : null
}

function resolveAmong(raw: string, entries: CatalogName[]): CatalogResolution {
  const query = compact(raw)
  for (const entry of entries) {
    if (entry.names.some((name) => compact(name) === query)) return { known: true, value: entry.value }
  }
  const prefix = query.length > 0 && entries.some((entry) => entry.names.some((name) => compact(name).startsWith(query)))
  return { known: false, suggestion: suggest(raw, entries), prefix }
}

/** Trait : libellé du catalogue ou un de ses alias de genre, écrit sous le libellé. */
export function resolveTrait(raw: string, traits: TraitCatalogEntry[]): CatalogResolution {
  return resolveAmong(
    raw,
    traits.map((trait) => ({ value: trait.label, names: [trait.label, ...trait.aliases] })),
  )
}

/** Caractéristique ou compétence : id Unity ou libellé, écrit sous l'id (« Armes de Poing » ⇒ `ArmesdePoing`). */
export function resolveCatalogId(raw: string, entries: SkillCheckCatalogEntry[]): CatalogResolution {
  return resolveAmong(
    raw,
    entries.map((entry) => ({ value: entry.id, names: [entry.id, entry.label] })),
  )
}

/** Connu ou non, sans chercher de suggestion : pour marquer une puce à chaque rendu. */
function knownAmong(raw: string, names: string[]): boolean {
  const query = compact(raw)
  return names.some((name) => compact(name) === query)
}

/** Le trait est-il au catalogue (libellé ou alias) ? Sans suggestion. */
export function isKnownTrait(raw: string, traits: TraitCatalogEntry[]): boolean {
  return traits.some((trait) => knownAmong(raw, [trait.label, ...trait.aliases]))
}

/** La caractéristique ou la compétence est-elle au catalogue (id ou libellé) ? Sans suggestion. */
export function isKnownCatalogId(raw: string, entries: SkillCheckCatalogEntry[]): boolean {
  return entries.some((entry) => knownAmong(raw, [entry.id, entry.label]))
}

/** Le flag est-il au catalogue Unity ou déclaré par le dialogue ? Sans suggestion. */
export function isKnownFlag(raw: string, catalogIds: string[], dialogueFlagIds: string[]): boolean {
  return knownAmong(raw, [...catalogIds, ...dialogueFlagIds].filter(Boolean))
}

/** Flag : catalogue Unity ou flags déclarés par le dialogue (`dialogueFlags`). */
export function resolveFlag(raw: string, catalogIds: string[], dialogueFlagIds: string[]): CatalogResolution {
  const ids = [...new Set([...catalogIds, ...dialogueFlagIds].filter(Boolean))]
  return resolveAmong(
    raw,
    ids.map((id) => ({ value: id, names: [id] })),
  )
}

const CATALOG_NAME: Record<Exclude<CatalogKind, 'flag'>, string> = {
  trait: 'catalogue des traits',
  attribute: 'catalogue des caractéristiques',
  skill: 'catalogue des compétences',
}

/** Message de refus d'une saisie, un seul par type (board `Graphe`, prop `inconnu`). */
export function catalogRefusalMessage(kind: CatalogKind, raw: string): string {
  const value = raw.trim()
  if (kind === 'flag') return `« ${value} » n'est ni au catalogue des flags ni dans les flags du dialogue : saisie refusée.`
  return `« ${value} » n'est pas au ${CATALOG_NAME[kind]} : saisie refusée.`
}

/**
 * Cible de renommage refusée (story 20.19 lot B) : seul le catalogue Unity fait foi, les flags
 * déclarés par le dialogue ne sont pas une cible.
 */
export function renameTargetRefusalMessage(kind: CatalogKind, raw: string): string {
  const name = kind === 'flag' ? 'catalogue des flags' : CATALOG_NAME[kind]
  return `« ${raw.trim()} » n'est pas au ${name} : renommage refusé.`
}

/** Valeur déjà au document mais hors catalogue : signalée, gardée telle quelle. */
export function catalogPresentUnknownMessage(kind: CatalogKind, raw: string): string {
  const value = raw.trim()
  if (kind === 'flag') return `« ${value} » n'est ni au catalogue des flags ni dans les flags du dialogue ; gardé tel quel.`
  return `« ${value} » n'est pas au ${CATALOG_NAME[kind]} ; gardé tel quel.`
}

/** Titre d'une puce dont la valeur est hors catalogue. */
export function outOfCatalogTitle(kind: CatalogKind): string {
  if (kind === 'flag') return 'hors catalogue des flags'
  return `hors ${CATALOG_NAME[kind]}`
}

/** Suffixe du résumé de rangée d'une valeur hors catalogue (« Empatique ≥ 5 (hors catalogue) »). */
export const OUT_OF_CATALOG_SUFFIX = ' (hors catalogue)'

/** Libellé du lien de suggestion : « Au catalogue : Empathique ». */
export const CATALOG_SUGGESTION_PREFIX = 'Au catalogue :'

/** Options d'autocomplétion des traits : chaque libellé, puis chaque alias (qui s'écrira sous son libellé). */
export function traitDatalistOptions(traits: TraitCatalogEntry[]): Array<{ value: string; label?: string }> {
  return [
    ...traits.map((trait) => ({ value: trait.label })),
    ...traits.flatMap((trait) => trait.aliases.map((alias) => ({ value: alias, label: trait.label }))),
  ]
}

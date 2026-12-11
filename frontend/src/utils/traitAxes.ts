/**
 * Valeur de départ d'un trait du PJ (vue Jouer, story 20.24 lot B) : celle que la base Notion
 * « Axes de caractère » donne au PJ de la fiche de scène, sinon 0. Un axe est bipolaire
 * (« Empathique ↔ Insensible ») et sa valeur va de −100 à +100 ; un trait vaut la valeur vue
 * depuis son pôle : `Empathique` = +v, `Insensible` = −v.
 *
 * Un trait se rapproche d'un pôle sans casse ni accents, au masculin comme au féminin : une
 * réponse exige `Loyal ≥ 5`, la base écrit « Loyale ↔ Traîtresse ».
 */
import type { GddTraitAxis } from '../types/gddFiches'

/** Terminaisons féminines → masculines, la plus longue d'abord. */
const FEMININE_ENDINGS: ReadonlyArray<readonly [string, string]> = [
  ['trice', 'teur'],
  ['euse', 'eu'],
  ['eux', 'eu'],
  ['esse', ''],
  ['elle', 'el'],
  ['enne', 'en'],
  ['ive', 'if'],
  // « Posée » / « Posé » : le e muet final part ensuite.
  ['ee', 'e'],
]

/** Forme comparable d'un nom de trait : sans casse, sans accents, ramenée au masculin. */
export function traitKey(name: string): string {
  let word = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
  for (const [ending, replacement] of FEMININE_ENDINGS) {
    if (word.length > ending.length + 2 && word.endsWith(ending)) {
      word = word.slice(0, -ending.length) + replacement
      break
    }
  }
  return word.endsWith('e') && word.length > 3 ? word.slice(0, -1) : word
}

/** Valeur de départ du trait d'après les axes du PJ ; 0 s'il n'est le pôle d'aucun axe. */
export function traitValueFromAxes(trait: string, axes: readonly GddTraitAxis[]): number {
  const key = traitKey(trait)
  if (!key) return 0
  for (const axis of axes) {
    if (!Number.isFinite(axis.value)) continue
    if (traitKey(axis.positive) === key) return axis.value
    if (traitKey(axis.negative) === key) return -axis.value
  }
  return 0
}

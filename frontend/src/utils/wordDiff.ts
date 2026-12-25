/**
 * Diff mot à mot d'une réécriture (story 20.13, board `Reecrire`) : base du diff dessiné dans le
 * texte rendu et de l'acceptation changement par changement (CTRL+→).
 *
 * Le texte se découpe en mots (lettres, chiffres, apostrophes, traits d'union), suites d'espaces
 * et signes isolés. Un changement est une suite contiguë non commune, en positions UTF-16 de
 * l'original (`end` exclu) ; une insertion pure a `start === end`, accrochée à sa position
 * d'origine. Deux changements séparés seulement par des espaces n'en font qu'un : « pas la
 * toile » → « rien » se lit d'un bloc.
 */

export interface WordChange {
  /** Début dans l'original (UTF-16, inclus). */
  readonly start: number
  /** Fin dans l'original (exclue) ; égale à `start` pour une insertion pure. */
  readonly end: number
  /** Texte retiré de l'original. */
  readonly del: string
  /** Texte qui le remplace. */
  readonly ins: string
}

const TOKEN_PATTERN = /\s+|[\p{L}\p{N}\p{M}_'’-]+|[^\s\p{L}\p{N}\p{M}_'’-]/gu

/** Jetons d'un texte, dans l'ordre ; leur concaténation rend le texte. */
export function tokenizeWords(text: string): string[] {
  return text.match(TOKEN_PATTERN) ?? []
}

const isSpace = (token: string) => /^\s+$/.test(token)

/** Un jeton commun, ou propre à l'un des deux textes. */
export type DiffOp<T> = { kind: 'equal' | 'del' | 'ins'; token: T }

/**
 * Alignement de deux suites de jetons par plus longue sous-suite commune. `equals` : égalité de deux
 * jetons ; par défaut leur texte.
 */
export function diffTokens<T>(
  a: readonly T[],
  b: readonly T[],
  equals: (left: T, right: T) => boolean = Object.is,
): DiffOp<T>[] {
  const n = a.length
  const m = b.length
  // Table LCS des suffixes : quelques centaines de jetons au plus (une réplique).
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i][j] = equals(a[i], b[j]) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const ops: DiffOp<T>[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (equals(a[i], b[j])) {
      ops.push({ kind: 'equal', token: a[i] })
      i++
      j++
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      ops.push({ kind: 'del', token: a[i++] })
    } else {
      ops.push({ kind: 'ins', token: b[j++] })
    }
  }
  while (i < n) ops.push({ kind: 'del', token: a[i++] })
  while (j < m) ops.push({ kind: 'ins', token: b[j++] })
  return ops
}

/**
 * Changements qui mènent de `original` à `replacement`, dans l'ordre, positions dans `original`.
 * `applyChanges(original, changes, changes.length) === replacement`.
 */
export function diffWords(original: string, replacement: string): WordChange[] {
  const ops = diffTokens(tokenizeWords(original), tokenizeWords(replacement))
  type Draft = { start: number; end: number; del: string; ins: string }
  const changes: Draft[] = []
  let position = 0
  let current: Draft | null = null
  // Espaces communs vus depuis le dernier changement : absorbés si un autre changement suit.
  let pendingSpaces = ''
  for (const op of ops) {
    if (op.kind === 'equal') {
      if (current && isSpace(op.token)) {
        pendingSpaces += op.token
      } else {
        if (current) changes.push(current)
        current = null
        pendingSpaces = ''
      }
      position += op.token.length
      continue
    }
    if (current && pendingSpaces) {
      current.end += pendingSpaces.length
      current.del += pendingSpaces
      current.ins += pendingSpaces
    } else if (!current) {
      current = { start: position, end: position, del: '', ins: '' }
    }
    pendingSpaces = ''
    if (op.kind === 'del') {
      current.end += op.token.length
      current.del += op.token
      position += op.token.length
    } else {
      current.ins += op.token
    }
  }
  if (current) changes.push(current)
  return changes
}

/** L'original avec ses `count` premiers changements appliqués (dans l'ordre du texte). */
export function applyChanges(original: string, changes: readonly WordChange[], count: number): string {
  let text = original
  // De droite à gauche : les positions des changements précédents restent valables.
  for (let index = Math.min(count, changes.length) - 1; index >= 0; index--) {
    const change = changes[index]
    text = text.slice(0, change.start) + change.ins + text.slice(change.end)
  }
  return text
}

/** Décale des changements calculés sur un extrait de position `offset` dans le texte entier. */
export function shiftChanges(changes: readonly WordChange[], offset: number): WordChange[] {
  return changes.map((change) => ({ ...change, start: change.start + offset, end: change.end + offset }))
}

const WORD = /[\p{L}\p{N}]/u

/** Mots (lettres ou chiffres) d'un texte, sans espaces ni ponctuation. */
function countWords(text: string): number {
  return tokenizeWords(text).filter((token) => WORD.test(token)).length
}

/** Mots retirés et ajoutés de `before` à `after`. */
export function lineDiffCounts(before: string, after: string): { removed: number; added: number } {
  const changes = diffWords(before, after)
  return {
    removed: changes.reduce((sum, change) => sum + countWords(change.del), 0),
    added: changes.reduce((sum, change) => sum + countWords(change.ins), 0),
  }
}

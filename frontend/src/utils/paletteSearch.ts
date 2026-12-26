/**
 * Recherche de la palette CTRL+K (story 20.25, lot C ; board `Palette`) : comparaison sans
 * accents ni casse, segments à surligner et extrait centré sur la correspondance.
 * Miroir de `fold_search_text` / `search_excerpt` (`services/text_folding.py`, `services/gdd_fiches_service.py`).
 */

export interface HighlightSegment {
  text: string
  highlight: boolean
}

/**
 * Texte comparable sans accents ni casse, **de même longueur** (en unités UTF-16) que
 * l'original : une position trouvée dans le texte replié vaut dans le texte affiché.
 */
export function foldSearchText(text: string): string {
  let out = ''
  for (const char of text) {
    if (char === '’' || char === '‘') {
      out += "'"
      continue
    }
    const first = Array.from(char.normalize('NFD'))[0] ?? char
    const lower = first.toLowerCase()
    out += lower.length === char.length ? lower : char
  }
  return out
}

/** Requête repliée : espaces en tête et en queue retirés, espaces internes réduits à un. */
export function foldSearchQuery(query: string): string {
  return foldSearchText(query.trim().replace(/\s+/g, ' '))
}

export function textMatches(text: string, foldedQuery: string): boolean {
  return foldedQuery.length > 0 && foldSearchText(text).includes(foldedQuery)
}

const EXCERPT_BEFORE = 34
const EXCERPT_AFTER = 70

/**
 * Segments d'un texte avec la première correspondance surlignée (`<mark>`).
 * `excerpt` : une ligne centrée sur la correspondance (34 caractères avant, coupée au mot ;
 * 70 après), bornée par « … ». Sans correspondance : le texte tel quel.
 * `foldedText` : `foldSearchText(text)` déjà calculé ; en `excerpt`, d'un texte sans espaces à réduire.
 */
export function highlightSegments(
  text: string,
  foldedQuery: string,
  mode: 'full' | 'excerpt' = 'full',
  foldedText?: string,
): HighlightSegment[] {
  const source = mode === 'excerpt' ? text.replace(/\s+/g, ' ').trim() : text
  const index = foldedQuery ? (foldedText ?? foldSearchText(source)).indexOf(foldedQuery) : -1
  if (index < 0) return [{ text: source, highlight: false }]
  let start = 0
  let end = source.length
  if (mode === 'excerpt') {
    start = Math.max(0, index - EXCERPT_BEFORE)
    if (start > 0) {
      const space = source.indexOf(' ', start)
      if (space > 0 && space < index) start = space + 1
    }
    end = Math.min(source.length, index + foldedQuery.length + EXCERPT_AFTER)
  }
  const segments: HighlightSegment[] = []
  const before = (start > 0 ? '…' : '') + source.slice(start, index)
  if (before) segments.push({ text: before, highlight: false })
  segments.push({ text: source.slice(index, index + foldedQuery.length), highlight: true })
  const after = source.slice(index + foldedQuery.length, end) + (end < source.length ? '…' : '')
  if (after) segments.push({ text: after, highlight: false })
  return segments
}

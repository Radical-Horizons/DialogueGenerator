/**
 * Résolution des noms canoniques GDD (alias, formes historiques).
 * Miroir simplifié de ``ElementRepository`` côté backend :
 * alias seul, ``alias + Nom``, ``Nom, alias``.
 */

export interface GddCatalogEntry {
  name: string
  data?: Record<string, unknown>
}

/** Normalise apostrophes / espaces pour comparaison insensible à la casse. */
export function normalizeGddNameForMatch(value: string): string {
  return value
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/\u201C/g, '"')
    .replace(/\u201D/g, '"')
    .replace(/\u00A0/g, ' ')
    .trim()
    .toLowerCase()
}

function aliasTokens(data: Record<string, unknown>): string[] {
  const values = data.values
  if (!values || typeof values !== 'object') return []
  const alias = (values as Record<string, unknown>).Alias
  if (alias == null || alias === '') return []
  return String(alias)
    .split(',')
    .map((part) => normalizeGddNameForMatch(part.trim()))
    .filter(Boolean)
}

function matchesAliasOrHistoricalName(
  data: Record<string, unknown>,
  normalizedSearch: string,
): boolean {
  const tokens = aliasTokens(data)
  if (tokens.includes(normalizedSearch)) return true
  const nom = data.Nom
  if (!nom) return false
  const normalizedNom = normalizeGddNameForMatch(String(nom))
  return tokens.some(
    (token) =>
      normalizedSearch === `${token} ${normalizedNom}`.trim() ||
      normalizedSearch === `${normalizedNom}, ${token}`.trim(),
  )
}

export function resolveGddCanonicalName(name: string, catalog: GddCatalogEntry[]): string {
  const normalized = normalizeGddNameForMatch(name)
  for (const item of catalog) {
    if (normalizeGddNameForMatch(item.name) === normalized) {
      return item.name
    }
    const data = item.data ?? {}
    const nom = data.Nom
    if (nom && normalizeGddNameForMatch(String(nom)) === normalized) {
      return item.name
    }
    if (matchesAliasOrHistoricalName(data, normalized)) {
      return item.name
    }
  }
  return name
}

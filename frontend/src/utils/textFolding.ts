/** Comparaison de textes et de noms : miroir de `services/text_folding.py`. */

export function stripAccents(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '')
}

/**
 * Forme comparable : casse, accents, guillemets et apostrophes typographiques, espaces ignorés.
 * « L’Éthérée » (traitement de texte) et « L'Éthérée » (code) sont le même personnage.
 */
export function comparableText(text: string): string {
  return stripAccents(text.replace(/[\u2018\u2019\u02bc`]/g, "'").replace(/[\u201c\u201d]/g, '"'))
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

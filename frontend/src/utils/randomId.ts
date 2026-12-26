/**
 * Hasard des identifiants. Toujours `getRandomValues` : `crypto.randomUUID` n'existe pas sur une page
 * ouverte en http par une adresse IP (téléphone sur le réseau local, production sans domaine), et
 * l'enregistrement y échouerait. Ni jsdom ni les e2e, sur localhost, ne le montrent : ESLint l'interdit.
 */
export function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('')
}

/** UUID v4. */
export function randomUuid(): string {
  const hex = randomHex(16)
  return [hex.slice(0, 8), hex.slice(8, 12), `4${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20)].join('-')
}

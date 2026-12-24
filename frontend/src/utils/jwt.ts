/** Lecture du contenu d'un JWT, sans vérifier sa signature : c'est le serveur qui fait foi. */
export interface JwtPayload {
  exp?: number
  role?: string
}

/** Contenu du jeton, `null` s'il est illisible. */
export function readJwtPayload(token: string): JwtPayload | null {
  const body = token.split('.')[1]
  if (!body) return null
  const base64 = body.replace(/-/g, '+').replace(/_/g, '/')
  try {
    return JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as JwtPayload
  } catch {
    return null
  }
}

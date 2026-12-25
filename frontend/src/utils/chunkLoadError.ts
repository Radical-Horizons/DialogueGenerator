/** Un morceau de l'application n'a pas pu être téléchargé, et la page ne s'est pas rechargée. */
export class ChunkLoadError extends Error {
  /** Oublie l'échec : la prochaine ouverture retente le téléchargement. */
  release: () => void = () => undefined

  constructor(chunk: string, cause: unknown) {
    super(`Une partie de l'application n'a pas pu être téléchargée (${chunk}).`, { cause })
    this.name = 'ChunkLoadError'
  }
}

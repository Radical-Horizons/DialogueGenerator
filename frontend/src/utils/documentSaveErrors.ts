export const DELETED_DIALOGUE_MESSAGE =
  "Cette scène a été supprimée : rien ne s'enregistre plus. La récupérer dans Réglages › Sauvegardes, ou en ouvrir une autre."

export function isDeletedDocumentError(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 404
}

interface HttpError {
  response?: { status?: number; data?: Record<string, unknown> }
}

/** Refus net : le serveur a répondu et n'a rien écrit. Sans réponse, ou en 5xx, on ne sait pas. */
export function isRefusedSave(error: unknown): boolean {
  const status = (error as HttpError)?.response?.status
  return status !== undefined && status < 500
}

/** Corps d'un 409 de révision : l'état que tient le serveur. */
export interface DocumentConflict {
  document: Record<string, unknown>
  revision: number
  saveId?: string | null
  recoveredRevision?: number | null
  recoveredFromRevision?: number | null
}

export interface LayoutConflict {
  layout: Record<string, unknown>
  revision: number
}

function conflictBodyOf(error: unknown): Record<string, unknown> | null {
  const response = (error as HttpError)?.response
  return response?.status === 409 && typeof response.data?.revision === 'number' ? response.data : null
}

export function documentConflictOf(error: unknown): DocumentConflict | null {
  return conflictBodyOf(error) as DocumentConflict | null
}

export function layoutConflictOf(error: unknown): LayoutConflict | null {
  return conflictBodyOf(error) as LayoutConflict | null
}

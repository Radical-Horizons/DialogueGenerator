export const DELETED_DIALOGUE_MESSAGE =
  "Ce dialogue a été supprimé : les modifications du graphe ne sont plus enregistrées. Ouvrez un autre dialogue."

export function isDeletedDocumentError(error: unknown): boolean {
  return (error as { response?: { status?: number } })?.response?.status === 404
}

export function revisionConflictOf(error: unknown): number | null {
  const response = (error as { response?: { status?: number; data?: { revision?: unknown } } })
    ?.response
  const revision = response?.data?.revision
  return response?.status === 409 && typeof revision === 'number' ? revision : null
}

export function conflictDocumentOf(error: unknown): Record<string, unknown> | undefined {
  const document = (error as { response?: { data?: { document?: unknown } } })?.response?.data
    ?.document
  return document && typeof document === 'object' ? (document as Record<string, unknown>) : undefined
}

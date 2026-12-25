export interface GraphRouteTarget {
  decodedDialogueId: string
  normalizedDialogueId: string
}

/** Identifiant de dialogue d'une adresse, décodé, avec et sans son extension `.json`. */
export function resolveGraphRouteTarget(
  rawDialogueId?: string | null
): GraphRouteTarget | null {
  const trimmedDialogueId = rawDialogueId?.trim()
  if (!trimmedDialogueId) return null

  const decodedDialogueId = decodeURIComponent(trimmedDialogueId)
  const normalizedDialogueId = decodedDialogueId.replace(/\.json$/i, '')
  if (!normalizedDialogueId) return null

  return {
    decodedDialogueId,
    normalizedDialogueId,
  }
}

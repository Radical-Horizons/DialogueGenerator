/** Contexte du GDD noté sur une réplique générée : ce que compare l'alerte « GDD modifié ». */
import type { GenerateNodeResponse } from '../types/graph'

/** Sous ses noms dans le nœud ; absent : la réplique n'a pas d'alerte. */
export interface GddContextNote {
  contextGddContentFingerprint?: string
  gddContextSelectionsSnapshot?: Record<string, unknown>
}

export function receivedGddNote(
  response: Pick<GenerateNodeResponse, 'context_gdd_content_fingerprint' | 'context_gdd_selections'>,
): GddContextNote {
  return {
    ...(response.context_gdd_content_fingerprint && {
      contextGddContentFingerprint: response.context_gdd_content_fingerprint,
    }),
    ...(response.context_gdd_selections && { gddContextSelectionsSnapshot: response.context_gdd_selections }),
  }
}

/** Les deux champs, toujours présents : un texte sans contexte noté efface celui du texte qu'il remplace. */
export function gddNoteOf(source: GddContextNote): GddContextNote {
  return {
    contextGddContentFingerprint: source.contextGddContentFingerprint,
    gddContextSelectionsSnapshot: source.gddContextSelectionsSnapshot,
  }
}

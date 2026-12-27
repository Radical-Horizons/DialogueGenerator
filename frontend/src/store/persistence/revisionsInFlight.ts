/**
 * Révisions que les envois en vol vont produire. Seul détenteur : en quittant la page, un
 * enregistrement part sans attendre leur réponse et doit deviner sur quoi il arrivera.
 */
import type { GraphState } from '../types/graphState'

/** Révision envoyée par chaque PUT en vol ; le serveur en tiendra la suivante. */
const inFlight: { document: number | null; layout: number | null } = { document: null, layout: null }
/** `saveId` du dernier PUT de document parti : la révision devinée ne vaut que s'il l'a écrite. */
let lastSentSaveId = ''

export interface ExpectedRevisions {
  document: number
  layout: number
  /** Le serveur refuse l'envoi si un autre que celui-là a écrit la révision devinée. */
  afterSaveId?: string
}

async function track<T>(stage: keyof typeof inFlight, revision: number, put: () => Promise<T>): Promise<T> {
  inFlight[stage] = revision
  try {
    return await put()
  } finally {
    if (inFlight[stage] === revision) inFlight[stage] = null
  }
}

export function trackDocumentRevision<T>(saveId: string, revision: number, put: () => Promise<T>): Promise<T> {
  lastSentSaveId = saveId
  return track('document', revision, put)
}

export function trackLayoutRevision<T>(revision: number, put: () => Promise<T>): Promise<T> {
  return track('layout', revision, put)
}

/** Ce que le serveur tiendra quand les envois en vol auront abouti. */
export function revisionsAfterFlight({
  documentRevision,
  layoutRevision,
}: Pick<GraphState, 'documentRevision' | 'layoutRevision'>): ExpectedRevisions {
  const { document, layout } = inFlight
  return {
    document: document !== null ? document + 1 : (documentRevision ?? 1),
    layout: layout !== null ? layout + 1 : (layoutRevision ?? 1),
    ...(document !== null ? { afterSaveId: lastSentSaveId } : {}),
  }
}

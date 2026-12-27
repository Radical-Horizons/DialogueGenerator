/** Un enregistrement, de son départ à sa réponse : ce qu'il envoie et la scène d'où il vient. */
import { AuthorError } from '../../types/errors'
import type { SaveOutcome } from '../../types/graph'
import { buildSavePayload } from '../../utils/graphSavePayload'
import type { GraphStore } from '../types/graphState'
import { openDialogueId } from '../utils/dialogueOrigin'
import type { PendingSave } from '../utils/serverVersion'
import type { ExpectedRevisions } from './revisionsInFlight'

/** Relances d'un même enregistrement : chacune répond à une écriture de l'autre version. */
export const MAX_CONFLICTS_PER_SAVE = 5

/**
 * L'instantané et ce qui en part sont repris de la scène ouverte après chaque fusion, saisie comprise :
 * document et disposition, qui peuvent être en vol ensemble, lisent donc toujours celui-ci.
 */
export interface OngoingSave extends PendingSave {
  readonly documentId: string
  /** La page se ferme : les envois doivent lui survivre. */
  readonly keepalive: boolean
  /** Envoi dont la révision a été devinée. */
  afterSaveId: string | undefined
  readonly outcome: SaveOutcome
  isSceneOpen: () => boolean
  /** Sa scène est ouverte et aucun enregistrement plus récent n'a pris la suite. */
  isActive: () => boolean
}

export function startSave(
  { getState, setState }: GraphStore,
  keepalive: boolean,
  expected?: ExpectedRevisions,
): OngoingSave {
  let saveSeq = 0
  setState((current) => {
    saveSeq = current.activeSaveSeq + 1
    return {
      activeSaveSeq: saveSeq,
      isSaving: true,
      lastSaveError: null,
      // Une relance hors ligne reste hors ligne tant qu'elle n'a pas abouti : l'indicateur ne
      // clignote pas « ENREGISTREMENT… » toutes les 3 s.
      syncStatus: current.syncStatus === 'offline' ? 'offline' : 'synced',
    }
  })
  getState().clearDocumentFieldErrors()
  const snap = getState()
  const documentId = openDialogueId(snap)
  if (!documentId || snap.document == null) {
    const message = 'Aucune scène chargée.'
    setState({ isSaving: false, lastSaveError: message, syncStatus: 'error' })
    throw new AuthorError(message)
  }
  const isSceneOpen = () => openDialogueId(getState()) === documentId && getState().activeLoadSeq === snap.activeLoadSeq
  return {
    documentId,
    keepalive,
    snap,
    payload: buildSavePayload(snap),
    versionMark: snap.pendingVersionOrigins[documentId],
    documentRevision: expected?.document ?? snap.documentRevision ?? 1,
    layoutRevision: expected?.layout ?? snap.layoutRevision ?? 1,
    afterSaveId: expected?.afterSaveId,
    outcome: { success: true, filename: documentId },
    isSceneOpen,
    isActive: () => isSceneOpen() && getState().activeSaveSeq === saveSeq,
  }
}

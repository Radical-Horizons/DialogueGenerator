/** Envoi du document : son corps, son nom (`saveId`) et ce que son accord fait savoir du serveur. */
import * as documentsAPI from '../../api/documents'
import type { PutDocumentResponse } from '../../types/documents'
import { isRefusedSave } from '../../utils/documentSaveErrors'
import { randomUuid } from '../../utils/randomId'
import type { GraphState, GraphStore, SentSave } from '../types/graphState'
import type { OngoingSave } from './ongoingSave'
import { trackDocumentRevision } from './revisionsInFlight'

/** Envois sans réponse gardés pour reconnaître les nôtres ; au-delà, la fusion les traite en autre version. */
const MAX_UNANSWERED_SAVES = 50

export async function putDocument({ getState, setState }: GraphStore, save: OngoingSave): Promise<PutDocumentResponse> {
  const { documentId, snap, payload, versionMark, documentRevision, afterSaveId } = save
  const saveId = randomUuid()
  const sent: SentSave = {
    saveId,
    document: payload.document,
    scene: snap.sceneDirty ? payload.scene : (snap.acknowledgedScene?.scene ?? null),
  }
  // Brouillon : une saisie en cours (condition à moitié remplie) ne doit pas faire refuser
  // toute la persistance ; l'export Unity garde sa propre validation stricte.
  const body = {
    document: snap.sceneDirty ? { ...payload.document, scene: payload.scene } : payload.document,
    revision: documentRevision,
    validationMode: 'draft' as const,
    // La scène ouverte vient du serveur : supprimée entre-temps, elle n'est pas recréée.
    mustExist: true,
    ...(versionMark ? { versionOrigin: versionMark.origin } : {}),
    ...(versionMark?.recovery ? { recoveredFromRevision: versionMark.recovery.from } : {}),
    saveId,
    ...(afterSaveId ? { afterSaveId } : {}),
  }
  const updateIfOpen = (partial: Partial<GraphState>) => {
    if (save.isSceneOpen()) setState(partial)
  }
  updateIfOpen({ unansweredSaves: [...getState().unansweredSaves, sent].slice(-MAX_UNANSWERED_SAVES) })
  try {
    const response = await trackDocumentRevision(saveId, documentRevision, async () =>
      (save.keepalive ? await documentsAPI.putDocumentKeepalive(documentId, body) : null) ??
      (await documentsAPI.putDocument(documentId, body)),
    )
    const { acknowledgedScene, unansweredSaves } = getState()
    updateIfOpen({
      acknowledgedScene: { document: sent.document, scene: sent.scene, layout: acknowledgedScene?.layout ?? {} },
      unansweredSaves: unansweredSaves.slice(unansweredSaves.indexOf(sent) + 1),
    })
    return response
  } catch (error) {
    if (isRefusedSave(error)) {
      updateIfOpen({ unansweredSaves: getState().unansweredSaves.filter((other) => other !== sent) })
    }
    throw error
  }
}

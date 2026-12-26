/**
 * Enregistrer la scène ouverte, dans cet ordre : copie au journal local, document, puis disposition.
 * Chaque réponse ne touche au store que si cet enregistrement est encore celui de la scène ouverte.
 */
import type { PutDocumentResponse } from '../../types/documents'
import type { SaveOutcome } from '../../types/graph'
import { documentConflictOf, type DocumentConflict } from '../../utils/documentSaveErrors'
import { acknowledgeJournal, writeJournalEntry } from '../../utils/graphJournal'
import { createQuietTask, QUIET_WORK_DELAY_MS } from '../../utils/quietWork'
import { savedDocument, settledHeader } from '../../utils/savedScene'
import { useGraphViewStore } from '../graphViewStore'
import type { GraphStore } from '../types/graphState'
import { announceServerVersion } from '../utils/announceServerVersion'
import { openDialogueId } from '../utils/dialogueOrigin'
import { answerConflict, readStoredLayout } from '../utils/serverVersion'
import { putDocument } from './documentPut'
import { freeJournalKeyOf, journalEntryOf } from './journalEntry'
import { isLayoutAcknowledged, saveLayout, watchLayoutPuts } from './layoutPut'
import { MAX_CONFLICTS_PER_SAVE, startSave, type OngoingSave } from './ongoingSave'
import { settleRejectedReplies } from './rejectedReplies'
import type { ExpectedRevisions } from './revisionsInFlight'
import { draftFieldErrors, reportSaveError } from './saveErrors'
import { settleVersionMark } from './sceneVersions'

/** La validation qui suit un enregistrement attend une pause (20.2) : elle ne retient pas la saisie. */
const quietValidation = createQuietTask(QUIET_WORK_DELAY_MS)

/**
 * 409 : la saisie repart de la version du serveur. Faux si un enregistrement plus récent de la
 * même scène (page quittée) s'en charge déjà.
 */
async function restartFromServer(
  store: GraphStore,
  save: OngoingSave,
  conflict: DocumentConflict,
): Promise<boolean> {
  const noLayoutPutSince = watchLayoutPuts()
  const stored = await readStoredLayout(save.documentId)
  if (save.isSceneOpen() && !save.isActive()) return false
  const next = answerConflict(
    store,
    save.documentId,
    conflict,
    { ...stored, isSettled: noLayoutPutSince() },
    save,
    save.isSceneOpen(),
  )
  Object.assign(save, next, { afterSaveId: undefined })
  return true
}

function validateAtRest({ getState }: GraphStore, save: OngoingSave): void {
  quietValidation.schedule(async () => {
    // La saisie a repris (le prochain enregistrement replanifie), ou le graphe a été
    // vidé ou remplacé : ne rien lancer.
    if (!save.isSceneOpen() || getState().hasUnsavedChanges) return
    try {
      await getState().validateGraph()
    } catch (validationError) {
      console.error('Validation après sauvegarde:', validationError)
    }
  })
}

export async function performSave(
  store: GraphStore,
  keepalive: boolean,
  expected?: ExpectedRevisions,
): Promise<SaveOutcome> {
  const { getState, setState } = store
  const save = startSave(store, keepalive, expected)
  const { documentId, outcome } = save

  // Avant le PUT : copiée ici, la saisie survit à un plantage de l'onglet.
  const journalKey = freeJournalKeyOf(save.snap, documentId)
  const writeJournal = () => {
    if (journalKey) void writeJournalEntry(journalEntryOf(journalKey, save))
  }

  writeJournal()
  // Le document réserve le quota keepalive avant le layout : c'est lui qu'on ne doit jamais perdre.
  let documentPut = putDocument(store, save)
  void documentPut.catch(() => undefined)
  // En quittant la page, plus rien ne s'exécute après la réponse du document : le layout part en même temps.
  let earlyLayout = keepalive && !isLayoutAcknowledged(store, save) ? saveLayout(store, save) : null
  void earlyLayout?.catch(() => undefined)

  try {
    let docRes: PutDocumentResponse | null = null
    for (let conflicts = 0; docRes === null; conflicts += 1) {
      try {
        docRes = await documentPut
      } catch (error) {
        const conflict = documentConflictOf(error)
        if (!conflict || conflicts >= MAX_CONFLICTS_PER_SAVE) throw error
        await earlyLayout?.catch(() => undefined)
        earlyLayout = null
        if (!(await restartFromServer(store, save, conflict))) return outcome
        writeJournal()
        documentPut = putDocument(store, save)
      }
    }
    settleVersionMark(store, save)
    settleRejectedReplies(store, save)
    if (save.versionMark) {
      announceServerVersion(save.versionMark, {
        documentId,
        title: save.payload.document.title,
        isOpen: openDialogueId(getState()) === documentId,
      })
    }
    if (!save.isActive()) return outcome
    const { revision } = docRes
    setState({
      ...settledHeader(getState(), save.snap),
      document: savedDocument(getState().document, save),
      documentRevision: revision,
    })
    const layoutRes =
      earlyLayout || !isLayoutAcknowledged(store, save) ? await (earlyLayout ?? saveLayout(store, save)) : null
    const { snap, payload } = save
    // Document et layout acquittés : l'entrée de cet enregistrement n'a plus lieu d'être.
    if (journalKey) void acknowledgeJournal(journalKey, snap.clientSeq)
    if (!save.isActive()) return outcome
    const current = getState()
    setState({
      document: savedDocument(current.document, save),
      // Positions remplacées pendant le PUT (annulation, restauration) : celles envoyées ont vieilli.
      ...(current.layout === snap.layout ? { layout: payload.layout } : {}),
      documentRevision: revision,
      ...(layoutRes ? { layoutRevision: layoutRes.revision } : {}),
      isSaving: false,
      hasUnsavedChanges: current.clientSeq !== snap.clientSeq,
      lastSaveError: null,
      documentFieldErrors: draftFieldErrors(snap, docRes),
      lastSavedAt: Date.now(),
      syncStatus: 'synced',
    })
    useGraphViewStore.getState().notifyDocumentSaved({ documentId, revision })
    validateAtRest(store, save)
    return { ...outcome, titleChanged: snap.titleDirty }
  } catch (error) {
    if (save.isActive()) reportSaveError(store, error)
    throw error
  }
}

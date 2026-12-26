/** Saisie retrouvée au journal local à l'ouverture d'une scène : la proposer, la reprendre, l'écarter. */
import type { DocumentGetResponse } from '../../types/documents'
import { discardJournal, readJournalEntry } from '../../utils/graphJournal'
import { buildSavePayload, type SavePayload } from '../../utils/graphSavePayload'
import { sameJson } from '../../utils/sameJson'
import { mergeScene, remoteChanges } from '../../utils/sceneMerge'
import { markAfterMerge, mergeablePayload, mergeableStored, payloadOf } from '../../utils/sceneRebase'
import { projectStoredDialogue } from '../../utils/storedDialogueProjection'
import { toPersistedLayout, toTextCardsWorkingLayout } from '../../utils/syncDocLayout'
import type { GraphState, GraphStore } from '../types/graphState'
import { aheadOfRecovery, replaceOpenScene } from '../utils/serverVersion'
import { journalKeyOf } from './journalEntry'

/**
 * Ouverture d'une scène : un journal identique au serveur est effacé (déjà acquitté) ; différent,
 * il est proposé à la reprise, jamais appliqué ni jeté en silence.
 */
export async function proposeJournalRecovery(
  { getState, setState }: GraphStore,
  documentId: string,
  served: DocumentGetResponse,
): Promise<void> {
  const loaded = getState()
  const key = journalKeyOf(loaded, documentId)
  if (!key) return
  const entry = await readJournalEntry(key)
  if (!entry) return
  const current = getState()
  if (current.activeLoadSeq !== loaded.activeLoadSeq || current.documentId !== documentId) return
  const payload = buildSavePayload(loaded)
  const isSameContent =
    sameJson(entry.document, payload.document) &&
    sameJson(entry.scene, payload.scene) &&
    sameJson(entry.flagBindings, payload.flagBindings)
  if (isSameContent && sameJson(entry.layout, toPersistedLayout(payload.layout))) {
    await discardJournal(key)
    return
  }
  // Le serveur a pu avancer par un envoi de cette même saisie, ou d'une saisie d'avant : ce n'est
  // pas une modification faite ailleurs, et la reprise part de lui.
  const sentFromHere = Boolean(served.saveId && entry.sentSaveIds?.includes(served.saveId))
  const conflict = (loaded.documentRevision ?? 1) > entry.baseRevision && !isSameContent && !sentFromHere
  const recovered = aheadOfRecovery(served, entry.baseRevision)
  setState({
    journalRecovery: {
      documentId,
      entry,
      conflict,
      recovered,
      base: conflict && !recovered ? (entry.base ?? null) : loaded.acknowledgedScene,
    },
  })
}

export function createJournalRecovery(
  store: GraphStore,
): Pick<GraphState, 'resumeJournal' | 'discardJournalRecovery'> {
  const { getState, setState } = store
  return {
    resumeJournal: () => {
      const state = getState()
      const recovery = state.journalRecovery
      if (!recovery || recovery.documentId !== state.documentId) return
      const { documentId } = recovery
      if (journalKeyOf(state, documentId)?.userId !== recovery.entry.userId) return
      const { entry, base, conflict, recovered } = recovery
      const lost: SavePayload = {
        document: entry.document,
        scene: entry.scene,
        layout: toTextCardsWorkingLayout(entry.layout),
        flagBindings: entry.flagBindings,
      }
      const before = mergeableStored(base)
      if (!base && entry.dirty) {
        // Sans base, tout écart passerait pour écrit ici : ce que l'entrée ne modifiait pas y reste neutre.
        if (!entry.dirty.title) before.title = entry.document.title as string | undefined
        if (!entry.dirty.scene) before.scene = entry.scene
        if (!entry.dirty.flags) before.flags = entry.flagBindings
      }
      const remote = remoteChanges(before, mergeablePayload(buildSavePayload(state)))
      const { scene: merged, report } = mergeScene(mergeablePayload(lost), remote)
      const payload = payloadOf(merged)
      const projected = projectStoredDialogue(payload.document, merged.layout, state.layoutSpacingMode)
      const pending = state.pendingVersionOrigins[documentId]
      let mark = conflict ? markAfterMerge(pending, remote, report) : undefined
      if (recovered) mark = { ...pending, origin: 'recovery', recovery: recovered }
      // Modification ordinaire : une étape d'annulation, puis l'autosave l'enregistre.
      getState()._pushUndoSnapshot()
      replaceOpenScene(store, { ...projected, document: payload.document }, {
        scene: merged.scene,
        dialogueFlagBindings: merged.flags,
        sceneDirty: state.sceneDirty || !sameJson(merged.scene, state.scene),
        titleDirty: state.titleDirty || merged.title !== state.document?.title,
        flagsDirty: state.flagsDirty || !sameJson(merged.flags, state.dialogueFlagBindings),
        ...(mark
          ? { pendingVersionOrigins: { ...state.pendingVersionOrigins, [documentId]: mark } }
          : {}),
        journalRecovery: null,
      })
      getState().markDirty()
    },

    discardJournalRecovery: () => {
      const recovery = getState().journalRecovery
      if (!recovery) return
      setState({ journalRecovery: null })
      void discardJournal(recovery.entry)
    },
  }
}

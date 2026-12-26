/**
 * Ouvrir, enregistrer, reprendre et restaurer la scène : ce fichier réunit les modules de
 * `store/persistence/`, chacun chargé d'une chose.
 */
import type { StateCreator } from 'zustand'
import { createJournalRecovery } from '../persistence/journalRecovery'
import { createLoading } from '../persistence/loading'
import { saveInTurn } from '../persistence/saveQueue'
import { createSceneVersions } from '../persistence/sceneVersions'
import type { GraphState } from '../types/graphState'

export type PersistenceSlice = Pick<
  GraphState,
  | 'loadDialogueByDocumentId'
  | 'loadDialogueFromRawJson'
  | 'saveDialogue'
  | 'incrementLoadSeq'
  | 'applyLoadResult'
  | 'setDeletingDocument'
  | 'resumeJournal'
  | 'discardJournalRecovery'
  | 'markVersionOrigin'
  | 'restoreSceneVersion'
>

export const createPersistenceSlice: StateCreator<GraphState, [], [], PersistenceSlice> = (set, _get, store) => ({
  ...createLoading(store),
  ...createJournalRecovery(store),
  ...createSceneVersions(store),
  saveDialogue: (options) => saveInTurn(store, options?.keepalive ?? false),
  setDeletingDocument: (deleting) => set({ isDeletingDocument: deleting }),
})

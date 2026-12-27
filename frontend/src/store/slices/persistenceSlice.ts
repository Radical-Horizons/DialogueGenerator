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
import { openDialogueId } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'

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

export const createPersistenceSlice: StateCreator<GraphState, [], [], PersistenceSlice> = (set, get, store) => ({
  ...createLoading(store),
  ...createJournalRecovery(store),
  ...createSceneVersions(store),
  saveDialogue: async (options) => {
    // Session tombée en invité sur une saisie en attente : le serveur la refuserait. Elle reste ici et au
    // journal local, et part quand son auteur se reconnecte.
    if (isSceneReadOnly(get())) return { success: false, filename: openDialogueId(get()) ?? '' }
    return saveInTurn(store, options?.keepalive ?? false)
  },
  setDeletingDocument: (deleting) => set({ isDeletingDocument: deleting }),
})

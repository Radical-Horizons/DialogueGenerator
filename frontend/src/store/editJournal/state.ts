/** Journal d'édition : forme de son état, et ce qu'il suit hors de l'état affiché. */
import type { StoreApi } from 'zustand'
import type { EditJournalEntry, JournalDismissed } from '../../types/editJournal'
import type { NewJournalVersion, ShownOption } from '../../utils/editJournalModel'
import type { LocalJournal } from '../utils/editJournalServer'
import type { GeneratedProvenance, ReplyOptions } from '../writeSlot/model'

export type EditJournalStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface EditJournalState extends LocalJournal {
  /** Document dont le journal est tenu (`documentId` du graphe). */
  dialogueId: string | null
  status: EditJournalStatus
  /** Phrase de l'échec quand `status` vaut `error`. */
  failure: string | null
  /** Faux en lecture seule, ou une fois déconnecté : rien n'est écrit au serveur. */
  canWrite: boolean
  load: (dialogueId: string, options: { canWrite: boolean }) => Promise<void>
  /** Déconnexion : plus aucun envoi, et le prochain `load` d'un compte relit le journal. */
  stopWriting: () => void
  /** Relit le journal après un échec (« Réessayer »). */
  retry: () => Promise<void>
  /** Ajoute une version à la réplique ; `before` : texte d'avant, à garder s'il n'est consigné nulle part. */
  recordVersion: (
    dialogueId: string,
    nodeId: string,
    version: NewJournalVersion,
    options?: { before?: string; restore?: boolean },
  ) => void
  /** La dernière version générée suit l'option affichée. */
  followShownOption: (dialogueId: string, nodeId: string, shown: ShownOption) => void
  /** Copie des options et de la provenance tenues par `writeSlotStore`. */
  setReplyState: (dialogueId: string, nodeId: string, reply: ReplyOptions | null, provenance: GeneratedProvenance | null) => void
  dismiss: (dialogueId: string, item: JournalDismissed) => void
  /** Enregistre tout de suite ce qui attend. */
  flush: () => Promise<void>
  reset: () => void
}

export type JournalStore = Pick<StoreApi<EditJournalState>, 'getState' | 'setState'>

export const emptyJournal = {
  dialogueId: null,
  status: 'idle' as EditJournalStatus,
  failure: null as string | null,
  entries: {} as Record<string, EditJournalEntry>,
  revision: 1,
  acknowledged: {} as Record<string, EditJournalEntry>,
  canWrite: false,
}

export function createJournalRuntime() {
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  const cancelSave = (): void => {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = null
  }
  return {
    /** Modifications locales faites / enregistrées : différents = quelque chose attend. */
    editSeq: 0,
    savedSeq: 0,
    /** Répliques dont options ou provenance ont changé ici depuis le dernier enregistrement. */
    touched: new Set<string>(),
    loadSeq: 0,
    cancelSave,
    /** Un enregistrement prévu remplace celui d'avant. */
    planSave: (delayMs: number, run: () => void): void => {
      cancelSave()
      saveTimer = setTimeout(() => {
        saveTimer = null
        run()
      }, delayMs)
    },
  }
}

export type JournalRuntime = ReturnType<typeof createJournalRuntime>

/** Une modification attend, et le journal est de ceux qui s'enregistrent. */
export function hasUnsavedEdits({ canWrite, status }: EditJournalState, { editSeq, savedSeq }: JournalRuntime): boolean {
  return canWrite && status === 'ready' && editSeq !== savedSeq
}

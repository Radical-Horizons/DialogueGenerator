/** Lire le journal de la scène ouverte, sans rien perdre de celui qu'on quitte. */
import { getEditJournal } from '../../api/editJournal'
import { failureMessage } from '../../types/errors'
import {
  isWorthRetrying,
  journalOf,
  leaveJournal,
  mergeWithServer,
  retryDelay,
  saveDetached,
  takeLeftJournal,
  type LocalJournal,
} from '../utils/editJournalServer'
import { hydrateReplies } from './replies'
import type { JournalSaving } from './saving'
import { emptyJournal, type EditJournalState, type JournalRuntime, type JournalStore } from './state'

export function createJournalLoading(store: JournalStore, runtime: JournalRuntime, saving: JournalSaving) {
  const { getState, setState } = store
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let retryAttempt = 0

  const cancelRetry = (): void => {
    if (retryTimer !== null) clearTimeout(retryTimer)
    retryTimer = null
  }

  /** Quitte le journal tenu et rend celui d'où part `dialogueId` : ce que l'auteur y avait laissé, sinon rien. */
  const changeDialogue = (previous: EditJournalState, dialogueId: string): LocalJournal => {
    runtime.cancelSave()
    if (previous.dialogueId && previous.canWrite && runtime.editSeq !== runtime.savedSeq) {
      const touched = new Set(runtime.touched)
      if (previous.status === 'ready') void saveDetached(previous.dialogueId, previous, touched)
      else leaveJournal(previous.dialogueId, previous, touched)
    }
    retryAttempt = 0
    const left = takeLeftJournal(dialogueId)
    runtime.editSeq = left ? 1 : 0
    runtime.savedSeq = 0
    runtime.touched.clear()
    for (const nodeId of left?.touched ?? []) runtime.touched.add(nodeId)
    return left ?? emptyJournal
  }

  const load: EditJournalState['load'] = async (dialogueId, { canWrite }) => {
    const previous = getState()
    const isOpen = previous.dialogueId === dialogueId && (previous.status === 'loading' || previous.status === 'ready')
    // Droit d'écrire obtenu (reconnexion) : un autre compte a pu écrire entre-temps, le journal se relit.
    if (isOpen && (previous.canWrite || !canWrite)) {
      setState({ canWrite })
      saving.schedule()
      return
    }
    cancelRetry()
    const { entries, revision, acknowledged } =
      previous.dialogueId === dialogueId ? previous : changeDialogue(previous, dialogueId)
    runtime.loadSeq += 1
    const seq = runtime.loadSeq
    setState({ dialogueId, status: 'loading', canWrite, entries, revision, acknowledged })
    try {
      const response = await getEditJournal(dialogueId)
      if (seq !== runtime.loadSeq) return
      // Écrit pendant le chargement (génération arrivée, retouche) : fusionné, jamais écrasé.
      const journal =
        runtime.editSeq !== runtime.savedSeq
          ? mergeWithServer(dialogueId, getState(), response, runtime.touched)
          : journalOf(response)
      retryAttempt = 0
      setState({ status: 'ready', ...journal })
      hydrateReplies(store, dialogueId)
      saving.schedule()
    } catch (error) {
      if (seq !== runtime.loadSeq) return
      console.warn('Journal d’édition illisible :', error)
      setState({ status: 'error', failure: failureMessage('Versions indisponibles', error) })
      if (!isWorthRetrying(error)) return
      retryTimer = setTimeout(() => {
        retryTimer = null
        void retry()
      }, retryDelay(retryAttempt))
      retryAttempt += 1
    }
  }

  const retry = async (): Promise<void> => {
    const { dialogueId, canWrite, status } = getState()
    if (!dialogueId || status !== 'error') return
    await getState().load(dialogueId, { canWrite })
  }

  return {
    load,
    retry,
    forget: (): void => {
      cancelRetry()
      retryAttempt = 0
    },
  }
}

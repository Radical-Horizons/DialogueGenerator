/**
 * Enregistrement du journal d'édition : seul, 800 ms après la dernière modification, un envoi à la
 * fois, et tout de suite quand l'onglet se masque ou que la page se ferme.
 */
import { putEditJournal, putEditJournalKeepalive } from '../../api/editJournal'
import { useGraphStore } from '../graphStore'
import type { GraphState } from '../types/graphState'
import { conflictOf, errorStatus, mergeWithServer } from '../utils/editJournalServer'
import { receiveReplies } from './replies'
import { hasUnsavedEdits, type JournalRuntime, type JournalStore } from './state'

/** Délai d'enregistrement après la dernière modification. */
export const EDIT_JOURNAL_SAVE_DELAY_MS = 800

export function createJournalSaving(store: JournalStore, runtime: JournalRuntime) {
  const { getState, setState } = store
  let inFlight: Promise<void> | null = null
  /** Une modification est arrivée pendant l'envoi : il en faut un autre. */
  let saveAgain = false

  const schedule = (): void => {
    if (hasUnsavedEdits(getState(), runtime)) runtime.planSave(EDIT_JOURNAL_SAVE_DELAY_MS, () => void save())
  }

  const send = async (retried: boolean): Promise<void> => {
    const { dialogueId, entries, revision } = getState()
    if (!dialogueId || !hasUnsavedEdits(getState(), runtime)) return
    const { editSeq, loadSeq } = runtime
    try {
      const response = await putEditJournal(dialogueId, { journal: { entries }, revision })
      if (loadSeq !== runtime.loadSeq) return
      runtime.savedSeq = editSeq
      if (editSeq === runtime.editSeq) runtime.touched.clear()
      setState({ revision: response.revision, acknowledged: entries })
    } catch (error) {
      if (loadSeq !== runtime.loadSeq) return
      const conflict = conflictOf(error)
      if (conflict) {
        setState(mergeWithServer(dialogueId, getState(), conflict, runtime.touched))
        receiveReplies(store, dialogueId)
        if (!retried) await send(true)
        return
      }
      if (errorStatus(error) === 403) setState({ canWrite: false })
      console.warn('Journal d’édition non enregistré :', error)
      // Pas de relance en boucle : la prochaine modification réessaiera.
      saveAgain = false
    }
  }

  const save = (): Promise<void> => {
    if (inFlight) {
      saveAgain = true
      return inFlight
    }
    inFlight = send(false).finally(() => {
      inFlight = null
      if (saveAgain) {
        saveAgain = false
        schedule()
      }
    })
    return inFlight
  }

  return {
    schedule,
    /** Le journal vient de changer : l'envoi attend une pause, et la fin de celui en vol. */
    saveSoon: (): void => {
      if (inFlight) saveAgain = true
      else schedule()
    },
    saveNow: (): Promise<void> => {
      runtime.cancelSave()
      return save()
    },
    forget: (): void => {
      inFlight = null
      saveAgain = false
    },
  }
}

export type JournalSaving = ReturnType<typeof createJournalSaving>

/** Envoie le journal quand la page s'en va, et quand la scène a été gardée entière face à une sauvegarde. */
export function installJournalSafeguards(store: JournalStore, runtime: JournalRuntime): void {
  // Scène gardée entière face à une sauvegarde : son journal y a reculé aussi, celui d'ici repart.
  useGraphStore.subscribe((state, previous) => {
    if (state.pendingVersionOrigins === previous.pendingVersionOrigins) return
    const { dialogueId, flush } = store.getState()
    const isRecovery = ({ pendingVersionOrigins }: GraphState) =>
      pendingVersionOrigins[dialogueId ?? '']?.origin === 'recovery'
    if (!isRecovery(state) || isRecovery(previous)) return
    runtime.editSeq += 1
    void flush()
  })

  // Onglet masqué : ce qui attend part tout de suite, la page est encore vivante.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void store.getState().flush()
  })
  // Page quittée : en keepalive (axios serait annulé), mais seulement si le document n'a rien à
  // enregistrer — le quota keepalive (64 Kio, partagé) lui revient : un historique perdu vaut
  // mieux qu'une réplique perdue.
  window.addEventListener('pagehide', () => {
    const { dialogueId, entries, revision } = store.getState()
    if (!dialogueId || !hasUnsavedEdits(store.getState(), runtime)) return
    if (useGraphStore.getState().hasUnsavedChanges) return
    runtime.cancelSave()
    const body = { journal: { entries }, revision }
    void putEditJournalKeepalive(dialogueId, body)
      .then((response) => (response ? undefined : putEditJournal(dialogueId, body)))
      .catch(() => {})
  })
}

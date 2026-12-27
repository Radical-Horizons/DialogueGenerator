/** Journal local de reprise : ce qui y est copié, pour quel compte, et quand la place est libre. */
import { buildSavePayload } from '../../utils/graphSavePayload'
import { isJournaled, type JournalEntry, type JournalKey } from '../../utils/graphJournal'
import { toPersistedLayout } from '../../utils/syncDocLayout'
import { useAuthStore } from '../authStore'
import type { GraphState } from '../types/graphState'
import { isSceneReadOnly } from '../utils/sceneAccess'
import type { PendingSave } from '../utils/serverVersion'

export function journalEntryOf(
  key: JournalKey,
  { snap, payload, documentRevision }: Pick<PendingSave, 'snap' | 'payload' | 'documentRevision'>,
): JournalEntry {
  return {
    ...key,
    seq: snap.clientSeq,
    baseRevision: documentRevision,
    base: snap.acknowledgedScene,
    sentSaveIds: snap.unansweredSaves.map(({ saveId }) => saveId),
    savedAt: Date.now(),
    document: payload.document,
    scene: payload.scene,
    layout: toPersistedLayout(payload.layout),
    flagBindings: payload.flagBindings,
  }
}

/** Entrée de journal du compte ouvert pour cette scène ; aucune pour qui ne peut pas y écrire. */
export function journalKeyOf(state: GraphState, documentId: string): JournalKey | null {
  const userId = useAuthStore.getState().user?.id
  return userId && !isSceneReadOnly(state) ? { userId, documentId } : null
}

/**
 * Où copier la saisie ; `null` tant qu'une reprise proposée à ce compte y attend sa réponse : son
 * entrée ne doit être ni réécrite ni effacée par l'enregistrement d'autre chose.
 */
export function freeJournalKeyOf(state: GraphState, documentId: string): JournalKey | null {
  const key = journalKeyOf(state, documentId)
  const proposed = state.journalRecovery?.entry
  return proposed?.documentId === documentId && proposed.userId === key?.userId ? null : key
}

/**
 * Entrée de journal de l'état courant, si une saisie non acquittée doit y être copiée : document
 * ouvert, modifiable, sans reprise en attente. `null` sinon. Même contenu que l'enregistrement.
 */
export function pendingJournalEntry(state: GraphState): JournalEntry | null {
  const documentId = state.documentId
  if (!documentId || !state.hasUnsavedChanges) return null
  const key = freeJournalKeyOf(state, documentId)
  if (!key) return null
  const documentRevision = state.documentRevision ?? 1
  if (isJournaled(key, state.clientSeq, documentRevision)) return null
  return journalEntryOf(key, { snap: state, payload: buildSavePayload(state), documentRevision })
}

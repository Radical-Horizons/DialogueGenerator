/**
 * Copie locale de la saisie avant le réseau (story 20.27 lot B). L'enregistrement journalise déjà
 * son instantané au départ du PUT ; il reste trois trous, qu'un onglet fermé ou un navigateur tué
 * transformait en perte : la fenêtre avant l'autosave, la saisie faite pendant un PUT en vol
 * (l'autosave attend qu'il revienne) et l'attente d'une relance après un échec.
 *
 * Ici, toute modification non acquittée est copiée au journal au plus tard `JOURNAL_WRITE_DELAY_MS`
 * après la première frappe, et tout de suite quand l'onglet passe en arrière-plan ou se ferme.
 * Rien dans `markDirty` : l'écriture coalescée vit hors du store, et ne se fait pas si
 * l'enregistrement a déjà copié le même instantané (`isJournaled`). La reprise reste celle de 20.28
 * (`JournalRecoveryBanner`), jamais silencieuse.
 */
import type { StoreApi, UseBoundStore } from 'zustand'
import { writeJournalEntry } from '../utils/graphJournal'
import { pendingJournalEntry } from './persistence/journalEntry'
import type { GraphState } from './types/graphState'

/**
 * Délai maximal entre une frappe et sa copie locale. Pas de report tant que la frappe continue :
 * une rafale s'écrit au plus une fois par délai. C'est elle qui couvre l'attente de l'autosave
 * (700 ms de pause, 3 s au plus en frappe continue).
 */
export const JOURNAL_WRITE_DELAY_MS = 150

type GraphStore = UseBoundStore<StoreApi<GraphState>>

export function installGraphJournalWriter(store: GraphStore): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    try {
      const entry = pendingJournalEntry(store.getState())
      if (entry) void writeJournalEntry(entry)
    } catch (error) {
      console.warn('Journal local : copie de la saisie impossible :', error)
    }
  }

  const unsubscribe = store.subscribe((state, previous) => {
    if (!state.hasUnsavedChanges) return
    if (
      state.clientSeq === previous.clientSeq &&
      state.documentRevision === previous.documentRevision &&
      state.hasUnsavedChanges === previous.hasUnsavedChanges &&
      state.journalRecovery === previous.journalRecovery
    ) {
      return
    }
    if (timer === null) timer = setTimeout(flush, JOURNAL_WRITE_DELAY_MS)
  })

  if (typeof window === 'undefined') return unsubscribe

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') flush()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('pagehide', flush)
  return () => {
    unsubscribe()
    if (timer !== null) clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', flush)
  }
}

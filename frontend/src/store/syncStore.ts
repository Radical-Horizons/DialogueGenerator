/**
 * Store Zustand pour gérer la synchronisation Notion.
 */
import { create } from 'zustand'
import * as vocabularyAPI from '../api/vocabulary'
import { getErrorMessage } from '../types/errors'

interface SyncState {
  // État de synchronisation
  isSyncing: boolean
  error: string | null
  
  // Actions
  syncFromNotion: () => Promise<{
    success: boolean
    error?: string
  }>
  clearError: () => void
}

export const useSyncStore = create<SyncState>()((set) => ({
  isSyncing: false,
  error: null,

  syncFromNotion: async () => {
    try {
      set({ isSyncing: true, error: null })
      
      // Synchroniser vocabulaire et guides en parallèle
      const [vocabResult, guidesResult] = await Promise.all([
        vocabularyAPI.syncVocabulary(),
        vocabularyAPI.syncNarrativeGuides(),
      ])

      if (vocabResult.success && guidesResult.success) {
        return { success: true }
      } else {
        const errors = [
          vocabResult.error,
          guidesResult.error,
        ]
          .filter(Boolean)
          .join('; ')
        set({ error: errors || 'Erreur lors de la synchronisation' })
        return { success: false, error: errors || 'Erreur lors de la synchronisation' }
      }
    } catch (err) {
      const errorMessage =
        getErrorMessage(err, 'Erreur lors de la synchronisation depuis Notion')
      set({ error: errorMessage })
      console.error('Erreur lors de la synchronisation:', err)
      return { success: false, error: errorMessage }
    } finally {
      set({ isSyncing: false })
    }
  },

  clearError: () => {
    set({ error: null })
  },
}))

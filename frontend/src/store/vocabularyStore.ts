/**
 * Store Zustand pour gérer le vocabulaire Alteir.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import * as vocabularyAPI from '../api/vocabulary'
import { getErrorMessage } from '../types/errors'

export type PopularityLevel =
  | 'Mondialement'
  | 'Régionalement'
  | 'Localement'
  | 'Communautaire'
  | 'Occulte'

export type VocabularyMode = 'all' | 'auto' | 'none'

export interface VocabularyConfig {
  Mondialement: VocabularyMode
  Régionalement: VocabularyMode
  Localement: VocabularyMode
  Communautaire: VocabularyMode
  Occulte: VocabularyMode
}

interface VocabularyState {
  // État du vocabulaire
  vocabularyConfig: VocabularyConfig
  termsByPopularity: Record<string, number> | null
  totalTerms: number
  
  // Actions
  setLevelMode: (level: PopularityLevel, mode: VocabularyMode) => void
  loadStats: () => Promise<void>
  clearError: () => void
  error: string | null
}

const DEFAULT_VOCABULARY_CONFIG: VocabularyConfig = {
  Mondialement: 'all',
  Régionalement: 'all',
  Localement: 'none',
  Communautaire: 'none',
  Occulte: 'none',
}

const STORAGE_KEY = 'vocabulary_store'

export const useVocabularyStore = create<VocabularyState>()(
  persist(
    (set) => ({
      vocabularyConfig: DEFAULT_VOCABULARY_CONFIG,
      termsByPopularity: null,
      totalTerms: 0,
      error: null,

      setLevelMode: (level, mode) => {
        set((state) => ({
          vocabularyConfig: {
            ...state.vocabularyConfig,
            [level]: mode,
          },
        }))
      },

      loadStats: async () => {
        try {
          set({ error: null })
          const stats = await vocabularyAPI.getVocabularyStats()
          set({
            termsByPopularity: stats.by_popularité,
            totalTerms: stats.total,
          })
        } catch (err) {
          const errorMessage =
            getErrorMessage(err, 'Erreur lors du chargement des statistiques')
          set({ error: errorMessage })
          console.error('Erreur lors du chargement des statistiques:', err)
        }
      },

      clearError: () => {
        set({ error: null })
      },
    }),
    {
      name: STORAGE_KEY,
      // Ne persister que vocabularyConfig, pas les autres états temporaires
      partialize: (state) => ({
        vocabularyConfig: state.vocabularyConfig,
      }),
    }
  )
)


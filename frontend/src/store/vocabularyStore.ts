/**
 * Store Zustand pour gérer le vocabulaire Alteir.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import * as vocabularyAPI from '../api/vocabulary'
import { getErrorMessage } from '../types/errors'

/** Portée d'un terme (« Scope » dans Notion), de la plus large à la plus secrète. */
export const POPULARITY_LEVELS = [
  'Mondialement',
  'Régionalement',
  'Localement',
  'Communautaire',
  'Intra-spécifique',
  'Occulte',
] as const

export type PopularityLevel = (typeof POPULARITY_LEVELS)[number]

export type VocabularyMode = 'all' | 'auto' | 'none'

export type VocabularyConfig = Record<PopularityLevel, VocabularyMode>

interface VocabularyState {
  // État du vocabulaire
  vocabularyConfig: VocabularyConfig
  termsByPopularity: Record<string, number> | null
  totalTerms: number
  lastSync: string | null
  guidesLastSync: string | null
  /** `null` tant que le serveur n'a pas répondu. */
  tokenConfigured: boolean | null
  
  // Actions
  setLevelMode: (level: PopularityLevel, mode: VocabularyMode) => void
  loadStats: () => Promise<void>
  clearError: () => void
  error: string | null
}

const DEFAULT_VOCABULARY_CONFIG: VocabularyConfig = {
  Mondialement: 'auto',
  Régionalement: 'auto',
  Localement: 'none',
  Communautaire: 'none',
  'Intra-spécifique': 'none',
  Occulte: 'none',
}

/**
 * Avant la version 1, le vocabulaire n'atteignait aucune génération : « Tout », alors posé d'office sur
 * les deux premiers niveaux, ajouterait 12 700 tokens à chaque prompt. Un niveau ajouté depuis prend son défaut.
 */
function migrateVocabulary(persisted: unknown): { vocabularyConfig: VocabularyConfig } {
  const kept = (persisted as { vocabularyConfig?: Partial<VocabularyConfig> } | null)?.vocabularyConfig ?? {}
  const untouched =
    kept.Mondialement === 'all' &&
    kept.Régionalement === 'all' &&
    [kept.Localement, kept.Communautaire, kept.Occulte].every((mode) => mode === 'none')
  return { vocabularyConfig: untouched ? DEFAULT_VOCABULARY_CONFIG : { ...DEFAULT_VOCABULARY_CONFIG, ...kept } }
}

const STORAGE_KEY = 'vocabulary_store'

export const useVocabularyStore = create<VocabularyState>()(
  persist(
    (set) => ({
      vocabularyConfig: DEFAULT_VOCABULARY_CONFIG,
      termsByPopularity: null,
      totalTerms: 0,
      lastSync: null,
      guidesLastSync: null,
      tokenConfigured: null,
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
            lastSync: stats.last_sync,
            guidesLastSync: stats.guides_last_sync,
            tokenConfigured: stats.token_configured,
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
      version: 1,
      migrate: migrateVocabulary,
      // Ne persister que vocabularyConfig, pas les autres états temporaires
      partialize: (state) => ({
        vocabularyConfig: state.vocabularyConfig,
      }),
    }
  )
)


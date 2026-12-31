/**
 * Choix d'inclure ou non les guides narratifs Alteir dans les générations, et ce que le modèle en reçoit.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import * as vocabularyAPI from '../api/vocabulary'
import { getErrorMessage } from '../types/errors'

interface NarrativeGuidesState {
  includeNarrativeGuides: boolean
  /** État de chaque guide ; `null` tant qu'il n'est pas lu. */
  guides: vocabularyAPI.NarrativeGuideStatus[] | null
  guidesError: string | null
  toggleGuides: () => void
  loadGuides: () => Promise<void>
}

const STORAGE_KEY = 'narrative_guides_store'

export const useNarrativeGuidesStore = create<NarrativeGuidesState>()(
  persist(
    (set) => ({
      includeNarrativeGuides: true,
      guides: null,
      guidesError: null,

      toggleGuides: () => {
        set((state) => ({
          includeNarrativeGuides: !state.includeNarrativeGuides,
        }))
      },

      loadGuides: async () => {
        try {
          set({ guides: await vocabularyAPI.getNarrativeGuidesStatus(), guidesError: null })
        } catch (err) {
          set({ guidesError: getErrorMessage(err, "L'état des guides n'a pas pu être lu.") })
        }
      },
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        includeNarrativeGuides: state.includeNarrativeGuides,
      }),
    }
  )
)

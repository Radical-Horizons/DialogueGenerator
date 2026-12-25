/**
 * Choix d'inclure ou non les guides narratifs Alteir dans les générations.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface NarrativeGuidesState {
  includeNarrativeGuides: boolean
  toggleGuides: () => void
}

const STORAGE_KEY = 'narrative_guides_store'

export const useNarrativeGuidesStore = create<NarrativeGuidesState>()(
  persist(
    (set) => ({
      includeNarrativeGuides: true,

      toggleGuides: () => {
        set((state) => ({
          includeNarrativeGuides: !state.includeNarrativeGuides,
        }))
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

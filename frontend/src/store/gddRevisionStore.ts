/**
 * Révision du GDD sur disque, vue par cette page : une synchro Notion ou une restauration
 * d'archive l'avance, et les catalogues de la scène se relisent.
 */
import { create } from 'zustand'

interface GddRevisionState {
  revision: number
  bump: () => void
}

export const useGddRevisionStore = create<GddRevisionState>((set) => ({
  revision: 0,
  bump: () => set((state) => ({ revision: state.revision + 1 })),
}))

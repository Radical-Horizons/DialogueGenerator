/**
 * Fenêtre « Renommer une mécanique… » (story 20.19 lot B) : ouverte depuis la palette, « Actions ▾ »
 * ou le lien « Renommer… » d'une valeur hors catalogue (qui préremplit type et De). Jamais invité,
 * lecture seule, téléphone ni sans scène chargée (`allowed`, posé par `SceneShell`). Ouvrir ferme le
 * popover des mécaniques : la fenêtre est modale.
 */
import { create } from 'zustand'
import type { MechanicKind } from '../utils/mechanicsOccurrences'
import { useGraphViewStore } from './graphViewStore'

export interface RenameMechanicPrefill {
  kind: MechanicKind
  from: string
}

interface RenameMechanicState {
  open: boolean
  prefill: RenameMechanicPrefill | null
  /**
   * Élément qui a ouvert la fenêtre : le focus y revient ; disparu, il va à la carte sélectionnée,
   * sinon à « Actions ▾ », sinon à l'en-tête de la scène (`RenameMechanicWindow`).
   */
  trigger: HTMLElement | null
  allowed: boolean
  setAllowed: (allowed: boolean) => void
  openRename: (prefill?: RenameMechanicPrefill | null) => void
  close: () => void
}

export const useRenameMechanicStore = create<RenameMechanicState>((set, get) => ({
  open: false,
  prefill: null,
  trigger: null,
  allowed: false,
  setAllowed: (allowed) => {
    if (get().allowed !== allowed) set({ allowed })
    if (!allowed && get().open) set({ open: false, prefill: null, trigger: null })
  },
  openRename: (prefill = null) => {
    if (!get().allowed) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    useGraphViewStore.getState().closeMechanics()
    set({
      open: true,
      prefill,
      trigger: active instanceof HTMLElement && active !== document.body ? active : null,
    })
  },
  close: () => set({ open: false, prefill: null, trigger: null }),
}))

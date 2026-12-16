/**
 * Popover ouvert de la barre d'état de la scène (story 20.14) : un seul à la fois. Sorti de
 * `SceneStatusBar` pour que la touche « ? » de `SceneShell` ouvre l'aide des raccourcis.
 */
import { create } from 'zustand'

export type SceneStatusPopover = 'health' | 'model' | 'shortcuts'

interface SceneStatusPopoverState {
  open: SceneStatusPopover | null
  toggle: (which: SceneStatusPopover) => void
  show: (which: SceneStatusPopover) => void
  close: () => void
}

export const useSceneStatusPopoverStore = create<SceneStatusPopoverState>()((set) => ({
  open: null,
  toggle: (which) => set((state) => ({ open: state.open === which ? null : which })),
  show: (which) => set({ open: which }),
  close: () => set({ open: null }),
}))

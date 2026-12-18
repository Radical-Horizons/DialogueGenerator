/**
 * Tiroir Versions de la scène (story 20.17) : réplique ouverte et droit d'ouvrir. Un seul tiroir à
 * la fois : ouvrir Versions ferme Discussion, Demander et Lot dans le même rendu (sinon le tiroir
 * qui part retire l'`inert` posé pour le nouveau) ; Contexte s'efface devant lui (`SceneShell`).
 * Jamais au téléphone ni sans scène chargée (`drawerAllowed`, posé par `SceneShell`).
 */
import { create } from 'zustand'
import { useAskStore } from './askStore'
import { useDiscussionStore } from './discussionStore'
import { useSceneLotStore } from './sceneLotStore'

interface VersionsDrawerState {
  nodeId: string | null
  drawerAllowed: boolean
  setDrawerAllowed: (allowed: boolean) => void
  open: (nodeId: string) => void
  /** Pastille « VERSIONS · n » : ouvre, ou referme si le tiroir est déjà sur cette réplique. */
  toggle: (nodeId: string) => void
  close: () => void
}

export const useVersionsDrawerStore = create<VersionsDrawerState>((set, get) => ({
  nodeId: null,
  drawerAllowed: false,
  setDrawerAllowed: (allowed) => {
    if (get().drawerAllowed !== allowed) set({ drawerAllowed: allowed })
    if (!allowed && get().nodeId !== null) set({ nodeId: null })
  },
  open: (nodeId) => {
    if (!get().drawerAllowed) return
    useDiscussionStore.getState().close()
    useAskStore.getState().close()
    useSceneLotStore.getState().closeDrawer()
    set({ nodeId })
  },
  toggle: (nodeId) => {
    if (get().nodeId === nodeId) get().close()
    else get().open(nodeId)
  },
  close: () => {
    if (get().nodeId !== null) set({ nodeId: null })
  },
}))

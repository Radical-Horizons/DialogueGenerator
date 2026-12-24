/**
 * Tiroir Versions de la scène (story 20.17) : réplique ouverte et droit d'ouvrir. Un seul tiroir à
 * la fois : ouvrir Versions ferme Discussion, Demander et Lot dans le même rendu (sinon le tiroir
 * qui part retire l'`inert` posé pour le nouveau) ; Contexte s'efface devant lui (`SceneShell`).
 * Jamais au téléphone ni sans scène chargée (`drawerAllowed`, posé par `SceneShell`).
 *
 * Versions de la scène entière (story 10.5) : même tiroir, autre cible (`scene`), jamais les deux.
 */
import { create } from 'zustand'
import { useAskStore } from './askStore'
import { useDiscussionStore } from './discussionStore'
import { useSceneLotStore } from './sceneLotStore'

interface VersionsDrawerState {
  nodeId: string | null
  /** Tiroir « Versions de la scène » ouvert. */
  scene: boolean
  drawerAllowed: boolean
  setDrawerAllowed: (allowed: boolean) => void
  open: (nodeId: string) => void
  /** Pastille « VERSIONS · n » : ouvre, ou referme si le tiroir est déjà sur cette réplique. */
  toggle: (nodeId: string) => void
  openScene: () => void
  close: () => void
}

function closeOtherDrawers(): void {
  useDiscussionStore.getState().close()
  useAskStore.getState().close()
  useSceneLotStore.getState().closeDrawer()
}

export const useVersionsDrawerStore = create<VersionsDrawerState>((set, get) => ({
  nodeId: null,
  scene: false,
  drawerAllowed: false,
  setDrawerAllowed: (allowed) => {
    if (get().drawerAllowed !== allowed) set({ drawerAllowed: allowed })
    if (!allowed) get().close()
  },
  open: (nodeId) => {
    if (!get().drawerAllowed) return
    closeOtherDrawers()
    set({ nodeId, scene: false })
  },
  openScene: () => {
    if (!get().drawerAllowed) return
    closeOtherDrawers()
    set({ nodeId: null, scene: true })
  },
  toggle: (nodeId) => {
    if (get().nodeId === nodeId) get().close()
    else get().open(nodeId)
  },
  close: () => {
    if (get().nodeId !== null || get().scene) set({ nodeId: null, scene: false })
  },
}))

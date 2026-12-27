/**
 * « Comparer deux répliques » (story 12.2, board `Comparer`) : première et seconde réplique de la
 * fenêtre, ouverte par la barre de sélection du Graphe (les deux d'un coup), le menu d'une carte, un
 * bloc du Script ou la palette (la seconde se choisit dans la liste). Rien n'est gardé ni écrit : la
 * fenêtre lit la scène ouverte. Un lecteur compare aussi ; jamais au téléphone, pour l'invité
 * ni sans scène chargée (`allowed`, posé par `SceneShell`).
 */
import { create } from 'zustand'
import { useGraphStore } from './graphStore'
import { useGraphViewStore } from './graphViewStore'
import { useSceneStatusPopoverStore } from './sceneStatusPopoverStore'

interface ReplyComparisonState {
  /** Première réplique ; `null` : fenêtre fermée. */
  firstId: string | null
  /** Seconde réplique ; `null` : la liste la demande. */
  secondId: string | null
  /** Scène ouverte à ce moment-là : une autre scène ferme la fenêtre sans parler de suppression. */
  documentId: string | null
  /** Élément qui a ouvert la fenêtre : le focus y revient, sinon à la première réplique. */
  trigger: HTMLElement | null
  allowed: boolean
  setAllowed: (allowed: boolean) => void
  openPicker: (firstId: string) => void
  openPair: (firstId: string, secondId: string) => void
  choose: (secondId: string) => void
  close: () => void
}

const CLOSED = { firstId: null, secondId: null, documentId: null, trigger: null }

export const useReplyComparisonStore = create<ReplyComparisonState>((set, get) => {
  const open = (firstId: string, secondId: string | null) => {
    if (!get().allowed || firstId === secondId) return
    const active = typeof document !== 'undefined' ? document.activeElement : null
    // Leurs popovers liraient ÉCHAP avant la fenêtre.
    useGraphViewStore.getState().closeMechanics()
    useSceneStatusPopoverStore.getState().close()
    set({
      firstId,
      secondId,
      documentId: useGraphStore.getState().documentId,
      trigger: active instanceof HTMLElement && active !== document.body ? active : null,
    })
  }
  return {
    ...CLOSED,
    allowed: false,
    setAllowed: (allowed) => {
      if (get().allowed !== allowed) set({ allowed })
      if (!allowed) get().close()
    },
    openPicker: (firstId) => open(firstId, null),
    openPair: (firstId, secondId) => open(firstId, secondId),
    choose: (secondId) => {
      const { firstId } = get()
      if (firstId !== null && firstId !== secondId) set({ secondId })
    },
    close: () => {
      if (get().firstId !== null) set(CLOSED)
    },
  }
})

/** Fenêtre ouverte : les écouteurs de la scène posés en capture sur `window` s'effacent devant elle. */
export const isComparingReplies = (): boolean => useReplyComparisonStore.getState().firstId !== null

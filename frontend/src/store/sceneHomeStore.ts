/**
 * Filtres et tri de l'Accueil des scènes (story 20.26 lot B). Les filtres vivent le temps de la
 * session (ils survivent à l'aller-retour dans une scène, pas au rechargement) ; le tri est gardé
 * sur ce poste, sous une clé propre à l'Accueil. Rien n'est écrit dans un document.
 */
import { create } from 'zustand'
import {
  EMPTY_SCENE_HOME_FILTERS,
  type SceneHomeFilters,
} from '../components/scene/shell/sceneHomeFilters'
import {
  isDialogueListSortType,
  loadDialogueListSort,
  saveDialogueListSort,
  type PersistedDialogueListSortType,
} from '../utils/dialogueListSort'

export const SCENE_HOME_SORT_STORAGE_KEY = 'dialogueGenerator.sceneHomeSort'

interface SceneHomeState {
  filters: SceneHomeFilters
  sort: PersistedDialogueListSortType
  setFilters: (patch: Partial<SceneHomeFilters>) => void
  /** « Retirer les filtres » : recherche et filtres à zéro, le tri reste. */
  clearFilters: () => void
  setSort: (sort: string) => void
}

export const useSceneHomeStore = create<SceneHomeState>((set) => ({
  filters: EMPTY_SCENE_HOME_FILTERS,
  sort: loadDialogueListSort(SCENE_HOME_SORT_STORAGE_KEY),
  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),
  clearFilters: () => set({ filters: EMPTY_SCENE_HOME_FILTERS }),
  setSort: (sort) => {
    if (!isDialogueListSortType(sort)) return
    saveDialogueListSort(sort, SCENE_HOME_SORT_STORAGE_KEY)
    set({ sort })
  },
}))

/** Tests : état de départ, tri relu sur ce poste. */
export function resetSceneHomeStore(): void {
  useSceneHomeStore.setState({
    filters: EMPTY_SCENE_HOME_FILTERS,
    sort: loadDialogueListSort(SCENE_HOME_SORT_STORAGE_KEY),
  })
}

/**
 * Filtres et tri de l'Accueil des scènes (story 20.26 lot B). Les filtres vivent le temps de la
 * session (ils survivent à l'aller-retour dans une scène, pas au rechargement ni à un changement de
 * compte) ; le tri est gardé
 * sur ce poste, sous une clé propre à l'Accueil, comme la vue Couvertures / Liste (story 20.20
 * lot C). Rien n'est écrit dans un document.
 */
import { create } from 'zustand'
import {
  EMPTY_SCENE_HOME_FILTERS,
  type SceneHomeFilters,
} from '../utils/sceneHomeFilters'
import {
  isDialogueListSortType,
  loadDialogueListSort,
  saveDialogueListSort,
  type PersistedDialogueListSortType,
} from '../utils/dialogueListSort'

export const SCENE_HOME_SORT_STORAGE_KEY = 'dialogueGenerator.sceneHomeSort'
/** Vue de l'Accueil (story 20.20 lot C) : Couvertures par défaut, Liste quand l'auteur l'a choisie. */
export const SCENE_HOME_VIEW_STORAGE_KEY = 'dialogueGenerator.sceneHomeView'

export type SceneHomeView = 'couvertures' | 'liste'
export const DEFAULT_SCENE_HOME_VIEW: SceneHomeView = 'couvertures'

function isSceneHomeView(value: unknown): value is SceneHomeView {
  return value === 'couvertures' || value === 'liste'
}

/** Vue gardée sur ce poste ; stockage refusé ou valeur inconnue ⇒ Couvertures. */
export function loadSceneHomeView(): SceneHomeView {
  try {
    const stored = localStorage.getItem(SCENE_HOME_VIEW_STORAGE_KEY)
    return isSceneHomeView(stored) ? stored : DEFAULT_SCENE_HOME_VIEW
  } catch {
    return DEFAULT_SCENE_HOME_VIEW
  }
}

function saveSceneHomeView(view: SceneHomeView): void {
  try {
    localStorage.setItem(SCENE_HOME_VIEW_STORAGE_KEY, view)
  } catch {
    // Stockage refusé (navigation privée) : le choix vaut pour la session.
  }
}

interface SceneHomeState {
  filters: SceneHomeFilters
  sort: PersistedDialogueListSortType
  view: SceneHomeView
  setFilters: (patch: Partial<SceneHomeFilters>) => void
  /** « Retirer les filtres » : recherche et filtres à zéro, le tri reste. */
  clearFilters: () => void
  setSort: (sort: string) => void
  setView: (view: SceneHomeView) => void
}

export const useSceneHomeStore = create<SceneHomeState>((set) => ({
  filters: EMPTY_SCENE_HOME_FILTERS,
  sort: loadDialogueListSort(SCENE_HOME_SORT_STORAGE_KEY),
  view: loadSceneHomeView(),
  setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),
  clearFilters: () => set({ filters: EMPTY_SCENE_HOME_FILTERS }),
  setSort: (sort) => {
    if (!isDialogueListSortType(sort)) return
    saveDialogueListSort(sort, SCENE_HOME_SORT_STORAGE_KEY)
    set({ sort })
  },
  setView: (view) => {
    if (!isSceneHomeView(view)) return
    saveSceneHomeView(view)
    set({ view })
  },
}))

/** Tests : état de départ, tri et vue relus sur ce poste. */
export function resetSceneHomeStore(): void {
  useSceneHomeStore.setState({
    filters: EMPTY_SCENE_HOME_FILTERS,
    sort: loadDialogueListSort(SCENE_HOME_SORT_STORAGE_KEY),
    view: loadSceneHomeView(),
  })
}

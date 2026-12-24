/**
 * État de disposition du graphe : cartes de texte de la scène, minimap, onglet de l'inspecteur.
 */
import { create } from 'zustand'

/** Onglets de l'inspecteur droit de l'éditeur de graphe. */
export type InspectorTab = 'node' | 'health' | 'quality' | 'slop' | 'cost'

interface UiLayoutState {
  /**
   * Cartes de texte de 360 px, paliers de zoom et positions de la scène (story 20.7) : vrai
   * tant que `GraphEditor` est monté. Posé au travers de `graphStore.setTextCardsMode`, qui remet
   * aussi le graphe ouvert à ces positions.
   */
  textCards: boolean
  setTextCards: (on: boolean) => void
  /** Onglet actif de l'inspecteur ; `null` = inspecteur replié. */
  inspectorTab: InspectorTab | null
  setInspectorTab: (tab: InspectorTab | null) => void
  /** Bascule un onglet : re-cliquer l'onglet actif replie l'inspecteur. */
  toggleInspectorTab: (tab: InspectorTab) => void
  /**
   * Minimap du graphe. Masquée par défaut : l'écran 2e n'en montre pas, et affichée
   * d'office elle recouvrait le coin bas-droit du canvas, où atterrissent les nœuds
   * générés — elle interceptait les clics sur leurs actions. « CARTE » dans la
   * barrette de zoom la ramène à la demande.
   */
  showGraphMinimap: boolean
  toggleGraphMinimap: () => void
}

export const useUiLayoutStore = create<UiLayoutState>()((set) => ({
  textCards: false,
  setTextCards: (on) => set({ textCards: on }),

  inspectorTab: 'node',

  setInspectorTab: (tab) => set({ inspectorTab: tab }),

  toggleInspectorTab: (tab) =>
    set((state) => ({ inspectorTab: state.inspectorTab === tab ? null : tab })),

  showGraphMinimap: false,
  toggleGraphMinimap: () => set((state) => ({ showGraphMinimap: !state.showGraphMinimap })),
}))

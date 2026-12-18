/**
 * État de disposition de l'UI (refonte 2026).
 *
 * Sur bureau, `inspectorTab` remplace les booléens indépendants `showValidationPanel`,
 * `showQualityLlmPanel`, `showAiSlopPanel`, `showSchemaValidationPanel` et
 * `showCostBreakdown` de `useGraphToolbar` : un seul onglet actif à la fois, donc
 * plus aucun empilement de panneaux au-dessus du canvas (écran 2e du handoff).
 *
 * Réf. `docs/design/refonte-ui-2026/etats-2a-2e.dc.html`, bloc `2e`.
 */
import { create } from 'zustand'

/** Onglets de l'inspecteur droit de l'éditeur de graphe. */
export type InspectorTab = 'node' | 'health' | 'quality' | 'slop' | 'cost'

/**
 * Sections de `/`, présentées dans la barre supérieure (écran 1c). L'ancienne page Générer
 * (`/` sans section) mène à la scène depuis la story 20.11, lot D (`DashboardRoute`).
 */
export type CenterPanelTab = 'edition' | 'graph'

/** Paramètre d'adresse qui porte la section active (cf. `useDashboardUrlMirror`). */
export const SECTION_URL_PARAM = 'section'

/** Section nommée par une adresse de `/`, ou `null` (adresse de l'ancienne page Générer). */
export function dashboardSectionFromSearch(search: string): CenterPanelTab | null {
  const section = new URLSearchParams(search).get(SECTION_URL_PARAM)
  return section === 'edition' || section === 'graph' ? section : null
}

/**
 * L'adresse se lit à la création du store : c'est elle qui fait revenir F5 sur la même
 * section, dès le premier rendu. Ensuite le store fait foi et l'adresse le recopie.
 */
function sectionFromUrl(): CenterPanelTab {
  if (window.location.pathname !== '/') return 'edition'
  return dashboardSectionFromSearch(window.location.search) ?? 'edition'
}

/**
 * Réglage « Ancien éditeur » de Réglages › Apparence (story 20.15) : masqué par défaut. Affiché,
 * il rend l'inspecteur (`GraphInspector`, `NodeEditorPanel`) partout, scène comprise, et les
 * sections Éditer et Graphe de `/` ; masqué, ces sections mènent à la scène (`DashboardRoute`).
 * Seul `ui.legacyInspector = '1'` l'affiche (l'ancienne valeur `'0'` le laisse masqué). Réglage
 * de ce poste, jamais du compte : un e2e qui l'allume ne touche pas le compte partagé.
 */
export const LEGACY_INSPECTOR_STORAGE_KEY = 'ui.legacyInspector'

function readLegacyInspectorFlag(): boolean {
  try {
    return window.localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

interface UiLayoutState {
  /**
   * Cartes de texte de 360 px, paliers de zoom et positions de la scène (story 20.7) : vrai
   * tant que la vue Graphe d'une scène est montée. Posé par `GraphEditor` selon son mode, au
   * travers de `graphStore.setTextCardsMode`, qui remet aussi le graphe ouvert à ces positions.
   */
  textCards: boolean
  setTextCards: (on: boolean) => void
  /** Réglage « Ancien éditeur » (story 20.15) : inspecteur et sections de `/` affichés. */
  legacyInspector: boolean
  setLegacyInspector: (on: boolean) => void
  /**
   * Section active. Dans la maquette la navigation vit dans la barre supérieure,
   * à côté du logo — pas au-dessus de la colonne de lecture. L'état est donc
   * partagé entre `Header` (qui l'affiche) et `Dashboard` (qui rend le contenu).
   */
  centerPanelTab: CenterPanelTab
  setCenterPanelTab: (tab: CenterPanelTab) => void
  /** Onglet actif de l'inspecteur ; `null` = inspecteur replié. */
  inspectorTab: InspectorTab | null
  setInspectorTab: (tab: InspectorTab | null) => void
  /** Bascule un onglet : re-cliquer l'onglet actif replie l'inspecteur. */
  toggleInspectorTab: (tab: InspectorTab) => void
  /**
   * Mode écriture des sections de `/` : `Ctrl+\` replie les deux panneaux latéraux et
   * efface le chrome de la barre supérieure ; un clic sur une pilule ramène chaque panneau.
   */
  writingMode: boolean
  setWritingMode: (on: boolean) => void
  toggleWritingMode: () => void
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

  legacyInspector: readLegacyInspectorFlag(),
  setLegacyInspector: (on) => {
    try {
      if (on) window.localStorage.setItem(LEGACY_INSPECTOR_STORAGE_KEY, '1')
      else window.localStorage.removeItem(LEGACY_INSPECTOR_STORAGE_KEY)
    } catch {
      // Stockage indisponible : le drapeau ne vaut que pour la session.
    }
    set({ legacyInspector: on })
  },

  centerPanelTab: sectionFromUrl(),
  setCenterPanelTab: (tab) => set({ centerPanelTab: tab }),

  inspectorTab: 'node',

  setInspectorTab: (tab) => set({ inspectorTab: tab }),

  toggleInspectorTab: (tab) =>
    set((state) => ({ inspectorTab: state.inspectorTab === tab ? null : tab })),

  writingMode: false,
  setWritingMode: (on) => set({ writingMode: on }),
  toggleWritingMode: () => set((state) => ({ writingMode: !state.writingMode })),

  showGraphMinimap: false,
  toggleGraphMinimap: () => set((state) => ({ showGraphMinimap: !state.showGraphMinimap })),
}))

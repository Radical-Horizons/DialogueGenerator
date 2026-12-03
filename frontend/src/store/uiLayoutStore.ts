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

/** Sections applicatives, présentées dans la barre supérieure (écran 1c). */
export type CenterPanelTab = 'generation' | 'edition' | 'graph'

/** Affichage des options d'un résultat (écran 2b) : une dépliée, ou toutes côte à côte. */
export type OptionsView = 'list' | 'columns'

/** Paramètre d'adresse qui porte la section active (cf. `useDashboardUrlMirror`). */
export const SECTION_URL_PARAM = 'section'

/**
 * L'adresse ne se lit qu'à la création du store : c'est elle qui fait revenir F5 sur la
 * même section, dès le premier rendu. Ensuite le store fait foi et l'adresse le recopie.
 */
function sectionFromUrl(): CenterPanelTab {
  if (window.location.pathname !== '/') return 'generation'
  const section = new URLSearchParams(window.location.search).get(SECTION_URL_PARAM)
  return section === 'edition' || section === 'graph' ? section : 'generation'
}

/** Drapeaux du prototype de cartes de texte (Story 20.2), lus à la création du store. */
export const TEXT_CARDS_STORAGE_KEY = 'ui.textCardsPrototype'
export const TEXT_CARDS_TEST_BARS_STORAGE_KEY = 'ui.textCardsTestBars'

function readStoredFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeStoredFlag(key: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(key, '1')
    else window.localStorage.removeItem(key)
  } catch {
    // Stockage indisponible : le drapeau ne vaut que pour la session.
  }
}

/**
 * Drapeau du panneau de droite (inspecteur, `NodeEditorPanel`) dans la scène (story 20.5,
 * lot D) : vrai par défaut, forcé à faux par `ui.legacyInspector = '0'`, sans bouton.
 * Son retrait (20.15) se mesure au compteur `ui.legacyInspectorOpens`.
 */
export const LEGACY_INSPECTOR_STORAGE_KEY = 'ui.legacyInspector'
export const LEGACY_INSPECTOR_OPENS_STORAGE_KEY = 'ui.legacyInspectorOpens'

export interface LegacyInspectorOpens {
  count: number
  lastOpenedAt: string | null
}

function readLegacyInspectorFlag(): boolean {
  try {
    return window.localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

/** Compteur local d'ouvertures de l'édition de nœud ; `null` si le stockage est illisible. */
export function readLegacyInspectorOpens(): LegacyInspectorOpens | null {
  let raw: string | null
  try {
    raw = window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY)
  } catch {
    return null
  }
  let parsed: Partial<LegacyInspectorOpens> | null = null
  try {
    parsed = raw ? (JSON.parse(raw) as Partial<LegacyInspectorOpens> | null) : null
  } catch {
    // Valeur illisible : le compteur repart de zéro.
  }
  const count = typeof parsed?.count === 'number' && Number.isFinite(parsed.count) ? parsed.count : 0
  const lastOpenedAt = typeof parsed?.lastOpenedAt === 'string' ? parsed.lastOpenedAt : null
  return { count, lastOpenedAt }
}

interface UiLayoutState {
  /**
   * Prototype de la preuve de performance 20.2 : cartes de texte de 360 px, flux gauche →
   * droite, paliers de zoom. Désactivé par défaut ; sans bouton, il se pose dans
   * `localStorage` puis se prend au rechargement.
   */
  textCardsPrototype: boolean
  setTextCardsPrototype: (on: boolean) => void
  /** Mesure d'information 20.2 : garder les nœuds de test actuels sur le canvas du prototype. */
  textCardsTestBars: boolean
  setTextCardsTestBars: (on: boolean) => void
  /** Inspecteur monté dans la scène (story 20.5, lot D ; faux en 20.9). */
  legacyInspector: boolean
  setLegacyInspector: (on: boolean) => void
  /** Une ouverture de plus de l'édition de nœud dans l'inspecteur, toutes routes. */
  recordLegacyInspectorOpen: () => void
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
   * Mode écriture (écran 2c) : `Ctrl+\` replie les deux panneaux latéraux et passe
   * la colonne de lecture à 760px / brief 17px. Rien n'est supprimé — les rails
   * gardent leurs compteurs et un clic ramène chaque panneau.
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
  /**
   * Vue des options générées. Gardée d'un lot à l'autre pendant la session : un
   * auteur qui compare en colonnes ne doit pas rebasculer à chaque génération.
   */
  optionsView: OptionsView
  setOptionsView: (view: OptionsView) => void
}

export const useUiLayoutStore = create<UiLayoutState>()((set) => ({
  textCardsPrototype: readStoredFlag(TEXT_CARDS_STORAGE_KEY),
  setTextCardsPrototype: (on) => {
    writeStoredFlag(TEXT_CARDS_STORAGE_KEY, on)
    set({ textCardsPrototype: on })
  },
  textCardsTestBars: readStoredFlag(TEXT_CARDS_TEST_BARS_STORAGE_KEY),
  setTextCardsTestBars: (on) => {
    writeStoredFlag(TEXT_CARDS_TEST_BARS_STORAGE_KEY, on)
    set({ textCardsTestBars: on })
  },

  legacyInspector: readLegacyInspectorFlag(),
  setLegacyInspector: (on) => {
    try {
      if (on) window.localStorage.removeItem(LEGACY_INSPECTOR_STORAGE_KEY)
      else window.localStorage.setItem(LEGACY_INSPECTOR_STORAGE_KEY, '0')
    } catch {
      // Stockage indisponible : le drapeau ne vaut que pour la session.
    }
    set({ legacyInspector: on })
  },
  recordLegacyInspectorOpen: () => {
    const current = readLegacyInspectorOpens()
    if (!current) return
    try {
      window.localStorage.setItem(
        LEGACY_INSPECTOR_OPENS_STORAGE_KEY,
        JSON.stringify({ count: current.count + 1, lastOpenedAt: new Date().toISOString() }),
      )
    } catch {
      // Stockage plein ou refusé : la mesure perd cette ouverture, l'édition n'en dépend pas.
    }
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

  optionsView: 'list',
  setOptionsView: (view) => set({ optionsView: view }),
}))

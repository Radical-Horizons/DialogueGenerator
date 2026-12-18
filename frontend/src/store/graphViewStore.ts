/**
 * Store Zustand de contrôle de vue du graphe.
 * Remplace le bus d'événements globaux `window.dispatchEvent(CustomEvent)`
 * par une API typée et explicite pour les commandes inter-composants :
 *   - focus/centrage sur un nœud
 *   - fitView après redimensionnement
 *   - édition de label d'edge
 *   - menu contextuel nœud
 *   - prompt viewer
 *   - panneau de génération IA
 *   - instance React Flow
 *   - protocole flush editor ↔ dialogue loader
 *   - notification suppression dialogue
 */
import { create } from 'zustand'
import type { ReactFlowInstance } from 'reactflow'

import type { FlagDefinition } from '../types/flags'
import type { ChoiceEffect } from '../types/choiceEffects'
import type { VisibilityEvalState } from '../types/visibilityConditions'
import { applyChoiceEffectsToEvalState } from '../utils/choiceEffects'
import { DEFAULT_EFFORT_POOL } from '../utils/effortPreview'
import type { ZoomTier } from '../utils/zoomTiers'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'

/** Autres vérifications du popover « Santé de la scène » servies par le graphe (fenêtres existantes). */
export type SceneCheckKind = 'cycles' | 'lore' | 'context' | 'quality'

/** Catalogue flags pour clamp preview (Story 9.4) — réglé par DialoguePreviewPanel. */
export type PreviewCatalogMap = Record<string, FlagDefinition>

export interface PreviewGameSystemsState {
  attributes: Record<string, number>
  skills: Record<string, number>
  effortPool: number
  reputationValues: Record<string, number>
  factionTitles: Record<string, string>
  simulationLimits: string[]
}

const DEFAULT_GAME_SYSTEMS_PREVIEW_STATE: PreviewGameSystemsState = {
  attributes: {},
  skills: {},
  effortPool: DEFAULT_EFFORT_POOL,
  reputationValues: {},
  factionTitles: {},
  simulationLimits: [],
}

export interface DocumentSavedSignal {
  documentId: string
  revision: number
  source: 'graph' | 'edition'
}

/**
 * Popover de mécaniques ouvert (story 20.9) : un seul dans l'app, réplique et réponses confondues.
 * `choiceKey` désigne la réponse (lot A), `null` la réplique elle-même (lot B : condition d'entrée,
 * flag posé). `owner` désigne la rangée de boutons qui l'a ouvert (carte ou bloc du Script, les deux
 * pouvant montrer la même réponse) ; `anchor`, le bouton sous lequel il s'ancre et où revient le focus.
 */
export interface MechanicsPopoverTarget {
  nodeId: string
  choiceKey: string | null
  owner: string
  anchor: string
}

/** Lentille de la vue Graphe d'une scène (story 20.9 lot B, board `Graphe`). */
export type SceneLens = 'texte' | 'technique'

export interface WriteSlotRequest {
  nodeId: string
  /** `null` : première cible ouverte de la réplique. */
  choiceIndex: number | null
  outcome: TestOutcomeHandle | null
}

/** Clé `localStorage` de la lentille : elle survit au rechargement. */
export const SCENE_LENS_STORAGE_KEY = 'ui.sceneLens'

/** Lentille enregistrée ; stockage illisible ou valeur inconnue : TEXTE. */
export function readStoredSceneLens(): SceneLens {
  try {
    return globalThis.localStorage?.getItem(SCENE_LENS_STORAGE_KEY) === 'technique' ? 'technique' : 'texte'
  } catch {
    return 'texte'
  }
}

function storeSceneLens(lens: SceneLens): void {
  try {
    globalThis.localStorage?.setItem(SCENE_LENS_STORAGE_KEY, lens)
  } catch {
    // Stockage refusé (navigation privée, quota) : la lentille vaut pour la session seulement.
  }
}

export interface GraphViewState {
  // --- Cartes de texte de la scène (stories 20.2, 20.7) ---
  /** Palier de zoom courant, posé à la fin d'un mouvement et non à chaque image. */
  zoomTier: ZoomTier
  setZoomTier: (tier: ZoomTier) => void
  /**
   * Positions du glisser en cours. Elles vivent ici, hors du store du graphe, pour que seul le
   * canvas se redessine à chaque image ; le store du graphe les reçoit en une fois au lâcher.
   */
  dragPositions: Record<string, { x: number; y: number }> | null
  setDragPositions: (positions: Record<string, { x: number; y: number }> | null) => void

  // --- Instance React Flow ---
  reactFlowInstance: ReactFlowInstance | null
  /** Conteneur du canvas : permet de placer un nœud dans la zone visible depuis la toolbar. */
  canvasElement: HTMLElement | null

  // --- Focus / FitView (FIFO : plusieurs focusNode successifs ne s'écrasent pas) ---
  focusQueue: string[]
  pendingFitView: boolean
  /** Demande ponctuelle de fitView sur un ensemble de nœuds (ex. cycle FR41). */
  pendingFitViewNodeIds: string[] | null
  /**
   * Demandes explicites de montrer le graphe (aller à une réplique depuis la palette ou
   * PROBLÈMES) : l'enveloppe de scène bascule en vue Graphe. Un `focusNode` seul (erreur
   * d'enregistrement, validation) ne change jamais la vue.
   */
  revealGraphRequests: number
  /** Demandes d'ouvrir la vue Jouer de la scène (P, « Jouer », « Preview scénario »). */
  playViewRequests: number
  /** Demandes d'ouvrir le Script (relecture : passage sans champ ouvert dans le graphe). */
  scriptViewRequests: number

  // --- Edge label edit ---
  edgeLabelEditRequest: { edgeId: string } | null

  /**
   * Nœud à ouvrir directement en édition dans l'inspecteur, au lieu de la vue lecture
   * (2e). Posé par la création manuelle : un nœud vide n'a rien à lire (Story 1.6 AC#2).
   */
  nodeEditRequest: string | null

  /**
   * Réponse à ouvrir en écriture (story 18.6, lot B) : posée par « + Réponse », servie par le
   * champ de cette réponse (`DialogueChoiceField`) dans la carte affichée ou le bloc du Script.
   */
  choiceEditRequest: { nodeId: string; choiceKey: string } | null

  /** Popover de mécaniques ouvert, réplique ou réponse, ou rien (story 20.9). */
  mechanicsPopover: MechanicsPopoverTarget | null

  /**
   * Vérification à ouvrir depuis le popover « Santé de la scène » (story 20.14) : servie par le
   * graphe (cycles, lore, contexte tronqué, note de qualité). Les flags s'ouvrent du popover même.
   */
  sceneCheckRequest: { kind: SceneCheckKind; seq: number } | null

  /**
   * Lentille de la vue Graphe (story 20.9 lot B) : TECHNIQUE montre ids, tags et mécaniques sur les
   * cartes au palier « écrire ». Gardée au rechargement (`localStorage`).
   */
  sceneLens: SceneLens
  setSceneLens: (lens: SceneLens) => void
  toggleSceneLens: () => void

  // --- Context menu (nœud) ---
  contextMenuRequest: { nodeId: string; x: number; y: number } | null

  // --- Prompt viewer ---
  promptViewerNodeId: string | null

  // --- Emplacement à écrire ---
  /**
   * « Générer nœud », CTRL+G, « Générer » d'un menu (story 20.11 lot D) : emplacement demandé.
   * Servi par `GraphEditor` : dans la scène, l'emplacement s'ouvre sur la carte ; dans la section
   * Graphe de `/`, la vue Graphe de la même scène s'ouvre avec lui.
   */
  writeSlotRequest: WriteSlotRequest | null

  // --- Flush editor protocol ---
  flushRequested: boolean
  flushCompleted: boolean
  saveRequested: boolean
  /**
   * Formulaires montés qui répondent à `requestFlush` (`NodeEditorPanel`). À zéro (scène sans
   * inspecteur, 20.9 lot C), l'enregistrement explicite n'attend aucune confirmation.
   */
  flushListeners: number

  // --- Dialogue deleted notification ---
  dialogueDeleted: string | null

  /**
   * Dernier enregistrement d'un document par le graphe ou par la section Éditer :
   * l'autre vue recharge sa copie (ou prévient si elle a une saisie en cours).
   */
  documentSaved: DocumentSavedSignal | null

  /** Le graphe n'a pas pu quitter ce dialogue : l'URL doit revenir dessus. */
  routeDialogueRevert: string | null

  /** Story 9.2 — valeurs simulées pour prévisualiser visibilité (flags / réputation). */
  visibilityEvalState: VisibilityEvalState

  /** Catalogue pour clamp effets (aligné EffectEditor). */
  previewCatalogById: PreviewCatalogMap | undefined
  /** Story 9.6 — état simulé stats FR94 pour rendu preview local. */
  previewGameSystemsState: PreviewGameSystemsState

  // --- Actions : instance ---
  /** `null` réinitialise la référence — l'état la porte déjà comme valeur initiale. */
  registerReactFlowInstance: (instance: ReactFlowInstance | null) => void
  registerCanvasElement: (element: HTMLElement | null) => void
  /**
   * Décale la vue du canvas de (dx, dy) px à l'écran, zoom inchangé (story 20.18 lot B : champ
   * gardé au-dessus du clavier logiciel). Faux sans instance React Flow.
   */
  panCanvasBy: (dx: number, dy: number) => boolean

  // --- Actions : focus / fitView ---
  focusNode: (nodeId: string) => void
  /** Retire le premier id de la file (consommé par GraphCanvas après traitement). */
  dequeueFocus: () => void
  clearFocus: () => void
  requestRevealGraph: () => void
  requestPlayView: () => void
  requestScriptView: () => void
  requestFitView: () => void
  clearFitView: () => void
  /** Centre la vue sur les nœuds donnés (ids graphe), consommé par GraphCanvasInner. */
  requestFitViewOnNodeIds: (nodeIds: string[]) => void
  clearFitViewNodeIdsRequest: () => void

  // --- Actions : edge label edit ---
  requestEdgeLabelEdit: (edgeId: string) => void
  clearEdgeLabelEdit: () => void

  requestNodeEdit: (nodeId: string) => void
  clearNodeEditRequest: () => void
  requestChoiceEdit: (nodeId: string, choiceKey: string) => void
  clearChoiceEditRequest: () => void
  requestSceneCheck: (kind: SceneCheckKind) => void
  clearSceneCheckRequest: (seq: number) => void
  /** Ouvre le popover de mécaniques (et ferme celui qui l'était, quel qu'il soit). */
  openMechanics: (target: MechanicsPopoverTarget) => void
  /** Ferme le popover ; avec `owner`, seulement s'il a été ouvert par cette rangée. */
  closeMechanics: (owner?: string) => void

  // --- Actions : context menu ---
  openContextMenu: (nodeId: string, x: number, y: number) => void
  closeContextMenu: () => void

  // --- Actions : prompt viewer ---
  openPromptViewer: (nodeId: string) => void
  closePromptViewer: () => void

  // --- Actions : emplacement à écrire ---
  /** Sans réponse : première cible ouverte de la réplique ; réponse testée sans issue : « 4 ISSUES ». */
  requestWriteSlot: (nodeId: string, choiceIndex?: number, outcome?: TestOutcomeHandle) => void
  clearWriteSlotRequest: () => void

  // --- Actions : flush editor protocol ---
  requestFlush: () => void
  confirmFlush: () => void
  requestSave: () => void
  clearSaveRequest: () => void
  resetFlush: () => void
  /** Inscrit un écouteur de `requestFlush` ; rend sa désinscription. */
  registerFlushListener: () => () => void

  // --- Actions : dialogue deleted ---
  notifyDialogueDeleted: (filename: string) => void
  clearDialogueDeleted: () => void

  notifyDocumentSaved: (signal: DocumentSavedSignal) => void
  requestRouteDialogueRevert: (filename: string) => void
  clearRouteDialogueRevert: () => void

  setVisibilityEvalFlag: (flagId: string, value: boolean | number | string) => void
  setVisibilityEvalReputation: (axisId: string, factionId: string, value: number) => void
  clearVisibilityEvalState: () => void
  /** Story 9.3 : applique les effets d'un choix sur l'état de simulation (ordre respecté). Passer le catalogue pour clamp compteur aligné backend. */
  applyChoiceEffectsSimulation: (
    effects: ChoiceEffect[],
    catalogById?: Record<string, FlagDefinition>,
  ) => void

  setPreviewCatalogById: (catalog: PreviewCatalogMap | undefined) => void
  setPreviewAttribute: (attributeId: string, value: number) => void
  setPreviewSkill: (skillId: string, value: number) => void

}

export const useGraphViewStore = create<GraphViewState>()((set, get) => ({
  zoomTier: 'write',
  setZoomTier: (tier) => set({ zoomTier: tier }),
  dragPositions: null,
  setDragPositions: (positions) => set({ dragPositions: positions }),

  reactFlowInstance: null,
  canvasElement: null,
  focusQueue: [],
  pendingFitView: false,
  pendingFitViewNodeIds: null,
  revealGraphRequests: 0,
  playViewRequests: 0,
  scriptViewRequests: 0,
  edgeLabelEditRequest: null,
  nodeEditRequest: null,
  choiceEditRequest: null,
  mechanicsPopover: null,
  sceneCheckRequest: null,
  sceneLens: readStoredSceneLens(),
  setSceneLens: (lens) => {
    storeSceneLens(lens)
    set({ sceneLens: lens })
  },
  toggleSceneLens: () =>
    set((s) => {
      const lens: SceneLens = s.sceneLens === 'technique' ? 'texte' : 'technique'
      storeSceneLens(lens)
      return { sceneLens: lens }
    }),
  contextMenuRequest: null,
  promptViewerNodeId: null,
  writeSlotRequest: null,
  flushRequested: false,
  flushCompleted: false,
  saveRequested: false,
  flushListeners: 0,
  dialogueDeleted: null,
  documentSaved: null,
  routeDialogueRevert: null,
  visibilityEvalState: { flags: {}, reputation: {} },
  previewCatalogById: undefined,
  previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,

  registerReactFlowInstance: (instance) => set({ reactFlowInstance: instance }),
  registerCanvasElement: (element) => set({ canvasElement: element }),
  panCanvasBy: (dx, dy) => {
    const instance = get().reactFlowInstance
    if (!instance || typeof instance.getViewport !== 'function') return false
    const { x, y, zoom } = instance.getViewport()
    instance.setViewport({ x: x + dx, y: y + dy, zoom })
    return true
  },

  focusNode: (nodeId) =>
    set((s) => ({
      focusQueue: [...s.focusQueue, nodeId],
    })),
  dequeueFocus: () =>
    set((s) => ({
      focusQueue: s.focusQueue.length > 0 ? s.focusQueue.slice(1) : [],
    })),
  clearFocus: () => set({ focusQueue: [] }),
  requestRevealGraph: () => set((s) => ({ revealGraphRequests: s.revealGraphRequests + 1 })),
  requestPlayView: () => set((s) => ({ playViewRequests: s.playViewRequests + 1 })),
  requestScriptView: () => set((s) => ({ scriptViewRequests: s.scriptViewRequests + 1 })),

  requestFitView: () => set({ pendingFitView: true }),
  clearFitView: () => set({ pendingFitView: false }),

  requestFitViewOnNodeIds: (nodeIds) => {
    const unique = [...new Set(nodeIds.filter((id) => id && id.trim() !== ''))]
    if (unique.length === 0) return
    set({ pendingFitViewNodeIds: unique })
  },
  clearFitViewNodeIdsRequest: () => set({ pendingFitViewNodeIds: null }),

  requestEdgeLabelEdit: (edgeId) => set({ edgeLabelEditRequest: { edgeId } }),
  clearEdgeLabelEdit: () => set({ edgeLabelEditRequest: null }),

  requestNodeEdit: (nodeId) => set({ nodeEditRequest: nodeId }),
  clearNodeEditRequest: () => set({ nodeEditRequest: null }),
  requestChoiceEdit: (nodeId, choiceKey) => set({ choiceEditRequest: { nodeId, choiceKey } }),
  clearChoiceEditRequest: () => set({ choiceEditRequest: null }),
  requestSceneCheck: (kind) =>
    set((state) => ({ sceneCheckRequest: { kind, seq: (state.sceneCheckRequest?.seq ?? 0) + 1 } })),
  clearSceneCheckRequest: (seq) =>
    set((state) => (state.sceneCheckRequest?.seq === seq ? { sceneCheckRequest: null } : state)),
  openMechanics: (target) => set({ mechanicsPopover: target }),
  closeMechanics: (owner) =>
    set((s) =>
      s.mechanicsPopover && (owner === undefined || s.mechanicsPopover.owner === owner)
        ? { mechanicsPopover: null }
        : s
    ),

  openContextMenu: (nodeId, x, y) => set({ contextMenuRequest: { nodeId, x, y } }),
  closeContextMenu: () => set({ contextMenuRequest: null }),

  openPromptViewer: (nodeId) => set({ promptViewerNodeId: nodeId }),
  closePromptViewer: () => set({ promptViewerNodeId: null }),

  requestWriteSlot: (nodeId, choiceIndex, outcome) =>
    set({
      writeSlotRequest: {
        nodeId,
        choiceIndex: choiceIndex ?? null,
        outcome: choiceIndex === undefined ? null : (outcome ?? null),
      },
    }),
  clearWriteSlotRequest: () => set({ writeSlotRequest: null }),

  requestFlush: () => set({ flushRequested: true, flushCompleted: false }),
  confirmFlush: () => set({ flushRequested: false, flushCompleted: true }),
  requestSave: () => set({ saveRequested: true }),
  clearSaveRequest: () => set({ saveRequested: false }),
  resetFlush: () => set({ flushRequested: false, flushCompleted: false, saveRequested: false }),
  registerFlushListener: () => {
    set((s) => ({ flushListeners: s.flushListeners + 1 }))
    let registered = true
    return () => {
      if (!registered) return
      registered = false
      set((s) => ({ flushListeners: Math.max(0, s.flushListeners - 1) }))
    }
  },

  notifyDialogueDeleted: (filename) => set({ dialogueDeleted: filename }),
  clearDialogueDeleted: () => set({ dialogueDeleted: null }),

  notifyDocumentSaved: (signal) => set({ documentSaved: signal }),
  requestRouteDialogueRevert: (filename) => set({ routeDialogueRevert: filename }),
  clearRouteDialogueRevert: () => set({ routeDialogueRevert: null }),

  setVisibilityEvalFlag: (flagId, value) =>
    set((s) => ({
      visibilityEvalState: {
        ...s.visibilityEvalState,
        flags: { ...s.visibilityEvalState.flags, [flagId]: value },
      },
    })),
  setVisibilityEvalReputation: (axisId, factionId, value) =>
    set((s) => {
      const key = `${axisId}::${factionId}`
      return {
        visibilityEvalState: {
          ...s.visibilityEvalState,
          reputation: { ...s.visibilityEvalState.reputation, [key]: value },
        },
      }
    }),
  clearVisibilityEvalState: () =>
    set({ visibilityEvalState: { flags: {}, reputation: {} } }),

  applyChoiceEffectsSimulation: (effects, catalogById) =>
    set((s) => ({
      visibilityEvalState: applyChoiceEffectsToEvalState(
        s.visibilityEvalState,
        effects,
        catalogById,
      ),
    })),

  setPreviewCatalogById: (catalog) => set({ previewCatalogById: catalog }),

  setPreviewAttribute: (attributeId, value) =>
    set((s) => ({
      previewGameSystemsState: {
        ...s.previewGameSystemsState,
        attributes: { ...s.previewGameSystemsState.attributes, [attributeId]: value },
      },
    })),

  setPreviewSkill: (skillId, value) =>
    set((s) => ({
      previewGameSystemsState: {
        ...s.previewGameSystemsState,
        skills: { ...s.previewGameSystemsState.skills, [skillId]: value },
      },
    })),
}))

/** Exposé uniquement en dev pour E2E Playwright (`requestSave` aligné sur la toolbar / Ctrl+S). */
declare global {
  interface Window {
    __graphViewStoreE2E?: typeof useGraphViewStore
  }
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.__graphViewStoreE2E = useGraphViewStore
}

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
import type { SkillCheckIssue } from '../utils/skillChecks'
import {
  findPlaythroughStartNode,
  type PlaythroughHistoryEntry,
  type PlaythroughStateSnapshot,
} from '../utils/scenarioPlaythroughEngine'
import type { Edge, Node } from 'reactflow'
import type { ZoomTier } from '../utils/zoomTiers'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'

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

export interface ScenarioPlaythroughState {
  active: boolean
  currentNodeId: string | null
  history: PlaythroughHistoryEntry[]
  visitedNodeIds: Record<string, true>
  visitedChoiceKeys: Record<string, true>
  forcedSkillCheckIssue: SkillCheckIssue | null
  showDevDrawer: boolean
  showGraphPeek: boolean
  /** Message éphémère (résultat test) affiché dans l'overlay. */
  transientMessage: string | null
}

const DEFAULT_SCENARIO_PLAYTHROUGH: ScenarioPlaythroughState = {
  active: false,
  currentNodeId: null,
  history: [],
  visitedNodeIds: {},
  visitedChoiceKeys: {},
  forcedSkillCheckIssue: null,
  showDevDrawer: false,
  showGraphPeek: false,
  transientMessage: null,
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

  // --- AI generation panel ---
  aiGenerationNodeId: string | null
  /** Réponse déjà choisie à l'ouverture (« À ÉCRIRE » d'une carte) ; null : l'auteur la choisit. */
  aiGenerationChoiceIndex: number | null
  /** Issue seule à écrire de cette réponse (« À ÉCRIRE » d'une ligne d'issue) ; null : toutes les vides. */
  aiGenerationOutcome: TestOutcomeHandle | null
  /**
   * « Générer la suite » depuis la section Éditer : dialogue à ouvrir dans le graphe,
   * puis nœud sur lequel ouvrir la génération. Consommé par `useDialogueLoader`.
   */
  continuationRequest: { filename: string; nodeId: string } | null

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

  /** Story 9.4 — mode preview scénario (simulation, pas de persistance document). */
  dialoguePreviewActive: boolean
  /** Lignes d'historique des effets appliqués en navigation preview. */
  previewEffectHistory: string[]
  /** Catalogue pour clamp effets (aligné EffectEditor). */
  previewCatalogById: PreviewCatalogMap | undefined
  /** Story 9.6 — état simulé stats FR94 pour rendu preview local. */
  previewGameSystemsState: PreviewGameSystemsState

  /** Mode Visual Novel — playthrough scénario. */
  scenarioPlaythrough: ScenarioPlaythroughState

  // --- Actions : instance ---
  /** `null` réinitialise la référence — l'état la porte déjà comme valeur initiale. */
  registerReactFlowInstance: (instance: ReactFlowInstance | null) => void
  registerCanvasElement: (element: HTMLElement | null) => void

  // --- Actions : focus / fitView ---
  focusNode: (nodeId: string) => void
  /** Retire le premier id de la file (consommé par GraphCanvas après traitement). */
  dequeueFocus: () => void
  clearFocus: () => void
  requestRevealGraph: () => void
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

  // --- Actions : AI generation ---
  openAIGeneration: (nodeId: string, choiceIndex?: number, outcome?: TestOutcomeHandle) => void
  closeAIGeneration: () => void
  requestContinuation: (filename: string, nodeId: string) => void
  clearContinuationRequest: () => void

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

  /** Story 9.4 : entre en preview avec état initial (isolé du document). */
  enterDialoguePreview: (initial: VisibilityEvalState) => void
  /** Story 9.4 : quitte le preview et efface simulation + historique. */
  exitDialoguePreview: () => void
  appendPreviewEffectHistory: (lines: string[]) => void
  clearPreviewEffectHistory: () => void
  setPreviewCatalogById: (catalog: PreviewCatalogMap | undefined) => void
  setPreviewAttribute: (attributeId: string, value: number) => void
  setPreviewSkill: (skillId: string, value: number) => void
  setPreviewEffortPool: (value: number) => void
  setPreviewSimulationLimits: (limits: string[]) => void
  consumePreviewEffort: (cost: number) => void

  /** Entre en mode playthrough VN avec état initial et nœud START. */
  enterScenarioPlaythrough: (
    initial: VisibilityEvalState,
    nodes: Node[],
    edges: Edge[],
  ) => void
  exitScenarioPlaythrough: () => void
  resetScenarioPlaythrough: (nodes: Node[], edges: Edge[]) => void
  setPlaythroughCurrentNode: (nodeId: string | null) => void
  pushPlaythroughHistory: (entry: PlaythroughHistoryEntry) => void
  popPlaythroughHistory: () => PlaythroughHistoryEntry | undefined
  markPlaythroughVisitedNode: (nodeId: string) => void
  markPlaythroughVisitedChoice: (choiceKey: string) => void
  setForcedSkillCheckIssue: (issue: SkillCheckIssue | null) => void
  togglePlaythroughDevDrawer: () => void
  togglePlaythroughGraphPeek: () => void
  setPlaythroughTransientMessage: (message: string | null) => void
  restorePlaythroughSnapshot: (snapshot: PlaythroughStateSnapshot) => void
  setScenarioPlaythroughPartial: (partial: Partial<ScenarioPlaythroughState>) => void
}

export const useGraphViewStore = create<GraphViewState>()((set) => ({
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
  edgeLabelEditRequest: null,
  nodeEditRequest: null,
  choiceEditRequest: null,
  mechanicsPopover: null,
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
  aiGenerationNodeId: null,
  aiGenerationChoiceIndex: null,
  aiGenerationOutcome: null,
  continuationRequest: null,
  flushRequested: false,
  flushCompleted: false,
  saveRequested: false,
  flushListeners: 0,
  dialogueDeleted: null,
  documentSaved: null,
  routeDialogueRevert: null,
  visibilityEvalState: { flags: {}, reputation: {} },
  dialoguePreviewActive: false,
  previewEffectHistory: [],
  previewCatalogById: undefined,
  previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,
  scenarioPlaythrough: { ...DEFAULT_SCENARIO_PLAYTHROUGH },

  registerReactFlowInstance: (instance) => set({ reactFlowInstance: instance }),
  registerCanvasElement: (element) => set({ canvasElement: element }),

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

  openAIGeneration: (nodeId, choiceIndex, outcome) =>
    set({
      aiGenerationNodeId: nodeId,
      aiGenerationChoiceIndex: choiceIndex ?? null,
      aiGenerationOutcome: choiceIndex === undefined ? null : (outcome ?? null),
    }),
  closeAIGeneration: () =>
    set({ aiGenerationNodeId: null, aiGenerationChoiceIndex: null, aiGenerationOutcome: null }),
  requestContinuation: (filename, nodeId) => set({ continuationRequest: { filename, nodeId } }),
  clearContinuationRequest: () => set({ continuationRequest: null }),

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

  enterDialoguePreview: (initial) =>
    set({
      dialoguePreviewActive: true,
      previewEffectHistory: [],
      visibilityEvalState: {
        flags: { ...initial.flags },
        reputation: { ...initial.reputation },
      },
    }),

  enterScenarioPlaythrough: (initial, nodes, edges) => {
    const startId = findPlaythroughStartNode(nodes, edges)
    set({
      dialoguePreviewActive: true,
      previewEffectHistory: [],
      visibilityEvalState: {
        flags: { ...initial.flags },
        reputation: { ...initial.reputation },
      },
      previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,
      scenarioPlaythrough: {
        ...DEFAULT_SCENARIO_PLAYTHROUGH,
        active: true,
        currentNodeId: startId,
        visitedNodeIds: startId ? { [startId]: true } : {},
      },
    })
  },

  exitDialoguePreview: () =>
    set({
      dialoguePreviewActive: false,
      previewEffectHistory: [],
      previewCatalogById: undefined,
      previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,
      visibilityEvalState: { flags: {}, reputation: {} },
      scenarioPlaythrough: { ...DEFAULT_SCENARIO_PLAYTHROUGH },
    }),

  exitScenarioPlaythrough: () =>
    set({
      dialoguePreviewActive: false,
      previewEffectHistory: [],
      previewCatalogById: undefined,
      previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,
      visibilityEvalState: { flags: {}, reputation: {} },
      scenarioPlaythrough: { ...DEFAULT_SCENARIO_PLAYTHROUGH },
    }),

  resetScenarioPlaythrough: (nodes, edges) =>
    set((s) => {
      const startId = findPlaythroughStartNode(nodes, edges)
      return {
        previewEffectHistory: [],
        previewGameSystemsState: DEFAULT_GAME_SYSTEMS_PREVIEW_STATE,
        scenarioPlaythrough: {
          ...DEFAULT_SCENARIO_PLAYTHROUGH,
          active: true,
          currentNodeId: startId,
          visitedNodeIds: startId ? { [startId]: true } : {},
          showDevDrawer: s.scenarioPlaythrough.showDevDrawer,
        },
      }
    }),

  appendPreviewEffectHistory: (lines) =>
    set((s) => ({
      previewEffectHistory: [...s.previewEffectHistory, ...lines],
    })),

  clearPreviewEffectHistory: () => set({ previewEffectHistory: [] }),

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

  setPreviewEffortPool: (value) =>
    set((s) => ({
      previewGameSystemsState: {
        ...s.previewGameSystemsState,
        effortPool: Number.isFinite(value) ? value : DEFAULT_EFFORT_POOL,
      },
    })),

  setPreviewSimulationLimits: (limits) =>
    set((s) => ({
      previewGameSystemsState: {
        ...s.previewGameSystemsState,
        simulationLimits: [...limits],
      },
    })),

  consumePreviewEffort: (cost) =>
    set((s) => ({
      previewGameSystemsState: {
        ...s.previewGameSystemsState,
        effortPool: Math.max(0, s.previewGameSystemsState.effortPool - Math.max(0, cost)),
      },
    })),

  setPlaythroughCurrentNode: (nodeId) =>
    set((s) => ({
      scenarioPlaythrough: { ...s.scenarioPlaythrough, currentNodeId: nodeId },
    })),

  pushPlaythroughHistory: (entry) =>
    set((s) => ({
      scenarioPlaythrough: {
        ...s.scenarioPlaythrough,
        history: [...s.scenarioPlaythrough.history, entry],
      },
    })),

  popPlaythroughHistory: () => {
    let popped: PlaythroughHistoryEntry | undefined
    useGraphViewStore.setState((s) => {
      const history = [...s.scenarioPlaythrough.history]
      popped = history.pop()
      return {
        scenarioPlaythrough: { ...s.scenarioPlaythrough, history },
      }
    })
    return popped
  },

  markPlaythroughVisitedNode: (nodeId) =>
    set((s) => ({
      scenarioPlaythrough: {
        ...s.scenarioPlaythrough,
        visitedNodeIds: { ...s.scenarioPlaythrough.visitedNodeIds, [nodeId]: true },
      },
    })),

  markPlaythroughVisitedChoice: (choiceKey) =>
    set((s) => ({
      scenarioPlaythrough: {
        ...s.scenarioPlaythrough,
        visitedChoiceKeys: { ...s.scenarioPlaythrough.visitedChoiceKeys, [choiceKey]: true },
      },
    })),

  setForcedSkillCheckIssue: (issue) =>
    set((s) => ({
      scenarioPlaythrough: { ...s.scenarioPlaythrough, forcedSkillCheckIssue: issue },
    })),

  togglePlaythroughDevDrawer: () =>
    set((s) => ({
      scenarioPlaythrough: {
        ...s.scenarioPlaythrough,
        showDevDrawer: !s.scenarioPlaythrough.showDevDrawer,
      },
    })),

  togglePlaythroughGraphPeek: () =>
    set((s) => {
      const nextPeek = !s.scenarioPlaythrough.showGraphPeek
      if (nextPeek && s.scenarioPlaythrough.currentNodeId) {
        return {
          scenarioPlaythrough: {
            ...s.scenarioPlaythrough,
            showGraphPeek: nextPeek,
          },
          focusQueue: [...s.focusQueue, s.scenarioPlaythrough.currentNodeId],
        }
      }
      return {
        scenarioPlaythrough: {
          ...s.scenarioPlaythrough,
          showGraphPeek: nextPeek,
        },
      }
    }),

  setPlaythroughTransientMessage: (message) =>
    set((s) => ({
      scenarioPlaythrough: { ...s.scenarioPlaythrough, transientMessage: message },
    })),

  restorePlaythroughSnapshot: (snapshot) =>
    set({
      visibilityEvalState: {
        flags: { ...snapshot.visibilityEvalState.flags },
        reputation: { ...snapshot.visibilityEvalState.reputation },
      },
      previewGameSystemsState: {
        attributes: { ...snapshot.previewGameSystemsState.attributes },
        skills: { ...snapshot.previewGameSystemsState.skills },
        effortPool: snapshot.previewGameSystemsState.effortPool,
        reputationValues: { ...snapshot.previewGameSystemsState.reputationValues },
        factionTitles: { ...snapshot.previewGameSystemsState.factionTitles },
        simulationLimits: [...snapshot.previewGameSystemsState.simulationLimits],
      },
      previewEffectHistory: [...snapshot.previewEffectHistory],
    }),

  setScenarioPlaythroughPartial: (partial) =>
    set((s) => ({
      scenarioPlaythrough: { ...s.scenarioPlaythrough, ...partial },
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

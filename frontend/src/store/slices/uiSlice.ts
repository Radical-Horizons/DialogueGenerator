/**
 * Slice UI du store graphe : état d'interface, cycles, métadonnées, dirty flag.
 */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
import type { GraphLayoutSpacingMode } from '../../utils/textCardLayout'
import { initialState } from '../types/graphState'
import * as graphAPI from '../../api/graph'
import { useAuthStore } from '../authStore'
import { useGraphViewStore } from '../graphViewStore'
import { nodeTargetDisplayLabel } from '../../utils/nodeTargetLabel'
import { visibleCycleHighlightNodeIds } from '../../utils/graphValidationSummary'
import { isTestBarId } from '../../utils/syncDocLayout'
import { cardIdOf } from '../../utils/textCardGraph'
import { toastManager } from '../toastStore'
import { pruneGraphValidationDiagnostics } from '../../utils/pruneGraphValidationDiagnostics'
import { captureDialogueOrigin, isOriginStillOpen } from '../utils/dialogueOrigin'
import { isSceneReadOnly } from '../utils/sceneAccess'
import { openSceneContext } from './sceneSlice'

const STORAGE_FULL = 'le stockage du navigateur est plein. Vider les données du site, puis réessayer.'
const CYCLE_NOT_MARKED = `Cycle non marqué : ${STORAGE_FULL}`
const CYCLE_NOT_UNMARKED = `Marque du cycle non retirée : ${STORAGE_FULL}`

/** Types lore renvoyés par validate-lore-explicit (erreurs + avertissements AC #4). */
const LORE_VALIDATION_TYPES = new Set<string>([
  'lore_contradiction_explicit',
  'lore_contradiction_potential',
  'lore_potential_ambiguity',
])

/** Nœuds que la vue montre : une barre de test ne s'y sélectionne, ne s'y cherche ni ne s'y compte. */
const shownNodes = (state: GraphState) => state.nodes.filter((node) => !isTestBarId(node.id))

/** Nœud à sélectionner : une barre de test renvoie à la carte de sa réponse. */
const selectableId = (state: GraphState, nodeId: string) => cardIdOf(nodeId, state.nodes)

export type UISlice = Pick<
  GraphState,
  | 'validateGraph'
  | 'pruneMissingDisplayNameErrors'
  | 'validateLoreExplicit'
  | 'setSelectedNode'
  | 'setSelectedNodes'
  | 'clearSelection'
  | 'jumpToNode'
  | 'findNodesByQuery'
  | 'setFilters'
  | 'resetFilters'
  | 'setLayoutSpacingMode'
  | 'setHighlightedNodes'
  | 'searchNodes'
  | 'getUniqueSpeakers'
  | 'markCycleAsIntentional'
  | 'unmarkCycleAsIntentional'
  | 'markDirty'
  | 'resetGraph'
  | 'setDocumentFieldErrors'
  | 'clearDocumentFieldError'
  | 'clearDocumentFieldErrors'
>

/** Rang de la dernière vérification demandée, et de celle dont le résultat est affiché. */
let lastValidationAsked = 0
let lastValidationShown = 0

export const createUISlice: StateCreator<GraphState, [], [], UISlice> = (set, get) => ({
  validateGraph: async () => {
    // L'invité ne corrige rien : la vérification du serveur lui est fermée.
    if (useAuthStore.getState().user?.role === 'guest') return
    try {
      const state = get()
      const origin = captureDialogueOrigin(state)
      const rank = ++lastValidationAsked
      const response = await graphAPI.validateGraph({
        nodes: state.nodes.map((n) => ({
          id: n.id,
          type: n.type,
          position: n.position,
          data: n.data,
        })),
        edges: state.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          type: e.type,
          label: e.label,
          data: e.data,
        })),
        document: state.document ?? undefined,
      })
      // Les ids se répètent d'une scène à l'autre : ces problèmes marqueraient les cartes d'une autre.
      if (!isOriginStillOpen(origin, get())) return
      // Une vérification demandée après celle-ci a déjà répondu : elle a lu une scène plus récente.
      if (rank < lastValidationShown) return
      lastValidationShown = rank

      const loreKept = get().validationErrors.filter((e) => LORE_VALIDATION_TYPES.has(e.type))
      // La scène s'écrit pendant la vérification : une réplique supprimée depuis n'a plus de problème.
      const { validationErrors: newValidationErrors } = pruneGraphValidationDiagnostics(
        { ...get(), validationErrors: [...response.errors, ...response.warnings, ...loreKept] },
        new Set(get().nodes.map((n) => n.id))
      )
      const prevErrors = get().validationErrors
      const prevCycleNodes = get().highlightedCycleNodes
      const newCycleNodes = visibleCycleHighlightNodeIds(
        newValidationErrors,
        get().intentionalCycles
      )
      const errorsUnchanged =
        prevErrors.length === newValidationErrors.length &&
        newValidationErrors.every((e, i) => prevErrors[i]?.node_id === e.node_id && prevErrors[i]?.type === e.type && prevErrors[i]?.severity === e.severity)
      const cyclesUnchanged =
        prevCycleNodes.length === newCycleNodes.length &&
        newCycleNodes.every((id) => prevCycleNodes.includes(id))
      if (!errorsUnchanged || !cyclesUnchanged) {
        set({ validationErrors: newValidationErrors, highlightedCycleNodes: newCycleNodes })
      }
    } catch (error) {
      console.error('Erreur lors de la validation:', error)
      throw error
    }
  },

  pruneMissingDisplayNameErrors: (nodeIds: string[]) => {
    if (nodeIds.length === 0) return
    const fixed = new Set(nodeIds)
    set((state) => ({
      validationErrors: state.validationErrors.filter(
        (e) => e.type !== 'missing_display_name' || !e.node_id || !fixed.has(e.node_id)
      ),
    }))
  },

  validateLoreExplicit: async () => {
    // Même contexte que la génération : celui de la fiche de scène, pas le panneau global.
    const scene = openSceneContext(get())
    const origin = captureDialogueOrigin(get())
    set({ loreExplicitValidationSummary: null })
    try {
      const state = get()
      const response = await graphAPI.validateLoreExplicit({
        nodes: state.nodes.map((n) => ({
          id: n.id,
          type: n.type,
          position: n.position,
          data: n.data,
        })),
        edges: state.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          type: e.type,
          label: e.label,
          data: e.data,
        })),
        context_selections: scene.contextSelections,
        scene_instruction: scene.brief,
        gdd_lore_facts: [],
      })
      if (!isOriginStillOpen(origin, get())) return
      const structuralAndOther = get().validationErrors.filter(
        (e) => !LORE_VALIDATION_TYPES.has(e.type)
      )
      const loreIssues = [...response.errors, ...(response.warnings ?? [])].map((e) => ({
        ...e,
        node_id: e.node_id,
      }))
      const mergedValidationErrors = [...structuralAndOther, ...loreIssues]
      set({
        validationErrors: mergedValidationErrors,
        highlightedCycleNodes: visibleCycleHighlightNodeIds(
          mergedValidationErrors,
          get().intentionalCycles
        ),
        loreExplicitValidationSummary: response.summary_explicit_only,
      })
    } catch (error) {
      console.error('Erreur lors de la validation lore explicite:', error)
      if (isOriginStillOpen(origin, get())) set({ loreExplicitValidationSummary: null })
      throw error
    }
  },

  setSelectedNode: (requestedId) => {
    const state = get()
    const nodeId = requestedId === null ? null : selectableId(state, requestedId)
    if (nodeId === null) {
      if (state.selectedNodeId === null && state.selectedNodeIds.length === 0) return
      set({ selectedNodeId: null, selectedNodeIds: [] })
    } else {
      if (state.selectedNodeId === nodeId && state.selectedNodeIds.length === 1 && state.selectedNodeIds[0] === nodeId) return
      set({ selectedNodeId: nodeId, selectedNodeIds: [nodeId] })
    }
  },

  /** Story 2.10 FR31: multi-sélection ; `selectedNodeId` est le premier de la liste. */
  setSelectedNodes: (requestedIds) => {
    const state = get()
    const nodeIds = [...new Set(requestedIds.map((id) => selectableId(state, id)))]
    const same = state.selectedNodeIds.length === nodeIds.length && nodeIds.every((id, i) => state.selectedNodeIds[i] === id)
    if (same) return
    const selectedNodeId = nodeIds.length === 0 ? null : nodeIds[0]
    set({ selectedNodeIds: nodeIds, selectedNodeId })
  },

  /** Story 2.10 FR31: vide sélection multiple et selectedNodeId. */
  clearSelection: () => {
    const state = get()
    if (state.selectedNodeIds.length === 0 && state.selectedNodeId === null) return
    set({ selectedNodeIds: [], selectedNodeId: null })
  },

  /** Story 2.8 FR29: centre sur le nœud et sélectionne. Appelle graphViewStore.focusNode() pour fitView. No-op si nodeId absent. */
  jumpToNode: (nodeId) => {
    const state = get()
    const exists = state.nodes.some((n) => n.id === nodeId)
    if (!exists) return
    set({ selectedNodeId: nodeId, selectedNodeIds: [nodeId] })
    useGraphViewStore.getState().focusNode(nodeId)
  },

  /** Story 2.9 FR30: appliquer filtres (types, speakers). */
  setFilters: (filters) => {
    set({ graphFilters: filters })
  },

  /** Story 2.9 FR30: réinitialiser les filtres. */
  resetFilters: () => {
    set({ graphFilters: {} })
  },

  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => {
    if (get().layoutSpacingMode === mode) return
    set({ layoutSpacingMode: mode })
  },

  /** Story 2.8 FR29: candidats par ID exact ou nom (displayName ?? première ligne de data.line ?? node.id). Exact d'abord, puis partiels. */
  findNodesByQuery: (query) => {
    const state = get()
    const q = query.trim()
    if (q === '') return []
    const qLower = q.toLowerCase()
    const exact: Array<{ id: string; label: string }> = []
    const partial: Array<{ id: string; label: string }> = []
    for (const node of shownNodes(state)) {
      const label = nodeTargetDisplayLabel(node)
      const labelLower = label.toLowerCase()
      if (node.id === q) {
        exact.push({ id: node.id, label })
      } else if (labelLower.includes(qLower) || node.id.toLowerCase().includes(qLower)) {
        partial.push({ id: node.id, label })
      }
    }
    return [...exact, ...partial]
  },

  setHighlightedNodes: (nodeIds) => {
    const current = get().highlightedNodeIds
    if (current.length === nodeIds.length && nodeIds.every((id, i) => current[i] === id)) return
    set({ highlightedNodeIds: nodeIds })
  },

  searchNodes: (query, filters) => {
    const state = get()
    const q = query.trim().toLowerCase()
    const speakerFilter = filters?.speaker?.trim().toLowerCase() ?? null
    return shownNodes(state).filter((node) => {
      const data = node.data as { line?: string; speaker?: string }
      const line = (data.line ?? '').toLowerCase()
      const speaker = (data.speaker ?? '').trim().toLowerCase()
      const textMatch = q === '' || line.includes(q)
      const speakerMatch = speakerFilter === null || speakerFilter === '' || speaker === speakerFilter
      return textMatch && speakerMatch
    }).map((n) => n.id)
  },

  getUniqueSpeakers: () => {
    const state = get()
    const speakerSet = new Set<string>()
    shownNodes(state).forEach((node) => {
      const speaker = (node.data as { speaker?: string })?.speaker?.trim()
      if (speaker) speakerSet.add(speaker)
    })
    return Array.from(speakerSet).sort()
  },

  markCycleAsIntentional: (cycleId) => {
    set((state) => {
      const newIntentionalCycles = state.intentionalCycles.includes(cycleId)
        ? state.intentionalCycles
        : [...state.intentionalCycles, cycleId]

      try {
        localStorage.setItem('graph_intentional_cycles', JSON.stringify(newIntentionalCycles))
      } catch (error) {
        console.error('Erreur lors de la sauvegarde des cycles intentionnels:', error)
        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
          toastManager.show(CYCLE_NOT_MARKED, 'error')
          return state
        }
      }

      return {
        intentionalCycles: newIntentionalCycles,
        highlightedCycleNodes: visibleCycleHighlightNodeIds(
          state.validationErrors,
          newIntentionalCycles
        ),
      }
    })
  },

  unmarkCycleAsIntentional: (cycleId) => {
    set((state) => {
      const newIntentionalCycles = state.intentionalCycles.filter((id) => id !== cycleId)

      try {
        localStorage.setItem('graph_intentional_cycles', JSON.stringify(newIntentionalCycles))
      } catch (error) {
        console.error('Erreur lors de la sauvegarde des cycles intentionnels:', error)
        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
          toastManager.show(CYCLE_NOT_UNMARKED, 'error')
          return state
        }
      }

      return {
        intentionalCycles: newIntentionalCycles,
        highlightedCycleNodes: visibleCycleHighlightNodeIds(
          state.validationErrors,
          newIntentionalCycles
        ),
      }
    })
  },

  markDirty: () => {
    if (isSceneReadOnly(get())) return
    set((state) => ({
      hasUnsavedChanges: true,
      clientSeq: state.clientSeq + 1,
    }))
    // Rien d'autre ici : le journal local s'écrit hors du store, coalescé (`graphJournalWriter`).
  },

  resetGraph: () => {
    const currentSeq = get().activeLoadSeq
    const currentLayoutSpacingMode = get().layoutSpacingMode
    set({
      ...initialState,
      // Une origine ou un rejet en attente appartient à son dialogue, pas au graphe affiché.
      pendingVersionOrigins: get().pendingVersionOrigins,
      rejectedReplies: get().rejectedReplies,
      activeLoadSeq: currentSeq,
      layoutSpacingMode: currentLayoutSpacingMode,
    })
  },

  setDocumentFieldErrors: (errors) => {
    set({ documentFieldErrors: errors })
  },

  clearDocumentFieldError: (nodeId, field) => {
    set({
      documentFieldErrors: get().documentFieldErrors.filter(
        (e) => !(e.nodeId === nodeId && e.field === field),
      ),
    })
  },

  clearDocumentFieldErrors: () => {
    set({ documentFieldErrors: [] })
  },
})

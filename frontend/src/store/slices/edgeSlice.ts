/** Liens du graphe : relier, délier, couleur des fils. */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
import type { Choice } from '../../types/dialogueNode'
import { TEST_HANDLE_TO_CHOICE_FIELD } from '../../utils/testNodeSync'
import { runGraphTransaction } from '../utils/runGraphTransaction'
import { graphDevWarn } from '../../utils/graphDevLog'
import { isConnectionAllowed } from '../../utils/graphConnectionRules'
import {
  linkNodes,
  outcomeHandleOfConnection,
  unlinkEdge,
  withDerivedEdgeColors,
  type LinkedGraph,
} from '../../utils/graphLinks'
import { testBarIdOf } from '../../utils/textCardGraph'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import type { DiagnosticLinkField } from '../../utils/sceneDiagnostics'
import { editChoiceList } from '../../utils/graphChoiceList'

const withCounts = ({ nodes, edges }: LinkedGraph, { dialogueMetadata }: GraphState) => ({
  nodes,
  edges,
  dialogueMetadata: { ...dialogueMetadata, node_count: nodes.length, edge_count: edges.length },
})

export type EdgeSlice = Pick<
  GraphState,
  'connectNodes' | 'linkTestOutcome' | 'unlinkChoiceTarget' | 'disconnectNodes' | 'normalizeEdgeColors'
>

export const createEdgeSlice: StateCreator<GraphState, [], [], EdgeSlice> = (set, get) => ({
  connectNodes: (
    sourceId: string,
    targetId: string,
    rawChoiceIndex?: number | null,
    connectionType: string = 'default',
    sourceHandle?: string,
    txOptions?: { skipUndo?: boolean; skipMarkDirty?: boolean }
  ) => {
    // L'API sérialise l'absence de choix en `null` : seul un entier désigne un choix.
    // Vécu le 2026-11-19 : « Générer la suite » d'une feuille posait une arête de choix
    // fantôme (`choice:__idx_null`) au lieu de `nextNode`, et le nœud restait orphelin.
    const choiceIndex = typeof rawChoiceIndex === 'number' ? rawChoiceIndex : undefined
    if (!isConnectionAllowed(sourceId, targetId)) {
      graphDevWarn('[Graph] Ignoring connection of a node to itself', { sourceId, targetId })
      return
    }

    const handle = sourceHandle || outcomeHandleOfConnection(connectionType)
    if (connectionType === 'choice' && choiceIndex === undefined && !handle) {
      graphDevWarn('[Graph] Ignoring ambiguous choice connection without choiceIndex', {
        sourceId,
        targetId,
      })
      return
    }
    const linked = linkNodes(get(), { sourceId, targetId, choiceIndex, connectionType, sourceHandle: handle })
    if (!linked) return
    runGraphTransaction(get, set, (state) => withCounts(linked, state), {
      skipUndo: txOptions?.skipUndo,
      skipMarkDirty: txOptions?.skipMarkDirty,
    })
  },

  unlinkChoiceTarget: (nodeId, choiceKey, rawFields) => {
    // Une cible absente n'a pas d'arête : on vide le champ du document, pas une arête du canvas.
    const fields: readonly DiagnosticLinkField[] = typeof rawFields === 'string' ? [rawFields] : rawFields
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode' || fields.length === 0) return false
    let changed = false
    const clear = (holder: Record<string, unknown>, field: DiagnosticLinkField) => {
      if (field === 'targetNode') {
        if (holder.targetNode === undefined || holder.targetNode === null || holder.targetNode === 'END') return
        // Comme une réponse sans suite : `END`, la réponse redevient « SUITE À ÉCRIRE ».
        holder.targetNode = 'END'
        changed = true
        return
      }
      if (holder[field] === undefined) return
      delete holder[field]
      changed = true
    }
    const patch = editChoiceList(node, state, (holder) => {
      if (choiceKey === null) {
        for (const field of fields) if (field === 'nextNode') clear(holder, field)
        return
      }
      const list = Array.isArray(holder.choices) ? (holder.choices as Record<string, unknown>[]) : []
      holder.choices = list.map((choice, index) => {
        if (choiceKeyOf(choice, index) !== choiceKey) return choice
        const next = { ...choice }
        for (const field of fields) if (field !== 'nextNode') clear(next, field)
        return next
      })
    })
    if (!patch || !changed) return false
    runGraphTransaction(get, set, () => patch, { skipSyncDoc: true })
    return true
  },

  linkTestOutcome: (cardId, choiceIndex, outcome, targetId) => {
    const state = get()
    const choice = (state.nodes.find((n) => n.id === cardId)?.data?.choices as Choice[] | undefined)?.[choiceIndex]
    if (!choice || choice[TEST_HANDLE_TO_CHOICE_FIELD[outcome] as keyof Choice] === targetId) return
    if (!isConnectionAllowed(cardId, targetId)) return
    const barId = testBarIdOf(cardId, choiceIndex)
    state.runAsSingleUndoStep(() => {
      // Une issue n'a qu'une suite : sans cela, l'ancien lien resterait dans le graphe historique.
      state.edges
        .filter((e) => e.source === barId && e.sourceHandle === outcome)
        .forEach((e) => get().disconnectNodes(e.id))
      get().connectNodes(barId, targetId, undefined, `test-${outcome}`, outcome)
    })
  },

  disconnectNodes: (edgeId: string, skipMarkDirty?: boolean) => {
    const edge = get().edges.find((e) => e.id === edgeId)
    if (!edge) return
    runGraphTransaction(get, set, (state) => withCounts(unlinkEdge(state, edge), state), {
      skipMarkDirty: !!skipMarkDirty,
    })
  },

  normalizeEdgeColors: (opts?: { skipMarkDirty?: boolean }) => {
    const edges = withDerivedEdgeColors(get().edges)
    if (!edges) return false
    runGraphTransaction(get, set, (state) => withCounts({ nodes: state.nodes, edges }, state), {
      skipUndo: true,
      skipMarkDirty: !!opts?.skipMarkDirty,
    })
    return true
  },
})

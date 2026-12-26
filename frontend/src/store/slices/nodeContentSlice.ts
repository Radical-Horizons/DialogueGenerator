/** Contenu d'un nœud : ses champs, l'option affichée d'une réplique, son tag et son nom. */
import type { StateCreator } from 'zustand'
import type { Node } from 'reactflow'
import type { GraphState } from '../types/graphState'
import { changedFieldKeys, graphContentKey } from '../../utils/graphNodeDiff'
import { computeNodeUpdate } from '../../utils/graphNodeUpdate'
import { patchTextFieldOnly, soleInSituTextField } from '../../utils/graphTextPatches'
import { deriveAutoDisplayName, nodeHasStructuralDisplayName } from '../../utils/nodeTargetLabel'
import { commitFieldEdit, endFieldEditBurst } from '../utils/fieldEditBurst'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type NodeContentSlice = Pick<
  GraphState,
  | 'updateNode'
  | 'endFieldEditBurst'
  | 'showNodeContent'
  | 'syncNodeDocumentId'
  | 'syncMissingDisplayNames'
  | 'batchTagNodes'
>

export const createNodeContentSlice: StateCreator<GraphState, [], [], NodeContentSlice> = (set, get) => ({
  syncNodeDocumentId: (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node?.data || typeof node.data !== 'object') return
    const d = { ...(node.data as Record<string, unknown>) }
    if (d.id === nodeId) return
    d.id = nodeId
    get().updateNode(nodeId, { data: d })
  },

  syncMissingDisplayNames: (nodeIds: string[]) => {
    const updated: string[] = []
    const state = get()
    state.runAsSingleUndoStep(() => {
      for (const nodeId of nodeIds) {
        const node = state.nodes.find((n) => n.id === nodeId)
        if (!node?.data || typeof node.data !== 'object') continue
        const data = node.data as Record<string, unknown>
        if (nodeHasStructuralDisplayName(data)) continue
        const displayName = deriveAutoDisplayName(node)
        if (!displayName.trim()) continue
        const nodesBefore = get().nodes
        get().updateNode(nodeId, { data: { ...data, displayName } }, true)
        if (get().nodes !== nodesBefore) updated.push(nodeId)
      }
    })
    if (updated.length > 0) get().markDirty()
    return updated
  },

  updateNode: (nodeId: string, updates: Partial<Node>, skipMarkDirty = false) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node) return
    const changed = changedFieldKeys(node, updates)
    if (changed.length === 0) return
    const textField =
      node.type === 'dialogueNode' && state.document != null
        ? soleInSituTextField(changed)
        : null
    const patch = textField
      ? patchTextFieldOnly(nodeId, textField, (updates.data as Record<string, unknown>)[textField], state)
      : computeNodeUpdate(node, updates, state)
    // Un appelant peut réécrire des valeurs que le store ne conserve pas (défauts d'un éditeur,
    // ligne d'un TestNode reconstruite depuis le choix) : sans changement effectif, ni étape
    // d'undo, ni redo vidé, ni document marqué modifié.
    const touchesNodeOutsideData = changed.some((key) => !key.startsWith('data.'))
    if (
      !textField &&
      !touchesNodeOutsideData &&
      graphContentKey(patch.nodes ?? state.nodes, patch.edges ?? state.edges, patch.document ?? state.document) ===
        graphContentKey(state.nodes, state.edges, state.document)
    ) {
      return
    }

    commitFieldEdit(get, set, `${nodeId}:${changed.join(',')}`, patch, skipMarkDirty)
  },

  endFieldEditBurst,

  showNodeContent: (nodeId, content) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return
    const data: Record<string, unknown> = { ...(node.data as Record<string, unknown>), ...content }
    let base = state
    const removed = Object.entries(content).filter(([, value]) => value === undefined).map(([field]) => field)
    if (content.choices.length > 0) removed.push('nextNode')
    if (removed.length > 0) {
      for (const field of removed) delete data[field]
      // Une mise à jour n'écrit au document que les champs définis : ceux que l'option n'a pas se retirent ici.
      if (state.document != null) {
        const document = JSON.parse(JSON.stringify(state.document)) as { nodes?: Record<string, unknown>[] }
        const docNode = document.nodes?.find((n) => n.id === nodeId)
        if (docNode) for (const field of removed) delete docNode[field]
        base = { ...state, document: document as GraphState['document'] }
      }
    }
    const patch = computeNodeUpdate(node, { data }, base)
    // Aucune étape d'undo : CTRL+Z retire la réplique entière, pas l'option affichée (20.11 lot C).
    endFieldEditBurst()
    runGraphTransaction(get, set, () => patch, { skipUndo: true, skipSyncDoc: true })
  },

  batchTagNodes: (nodeIds: string[], tag: string) => {
    const state = get()
    let updatedCount = 0
    state.runAsSingleUndoStep(() => {
      for (const nodeId of nodeIds) {
        const node = state.nodes.find((n) => n.id === nodeId)
        if (!node) continue
        const currentData = (node.data ?? {}) as Record<string, unknown>
        const nodesBefore = get().nodes
        get().updateNode(nodeId, { data: { ...currentData, tag } }, true)
        if (get().nodes !== nodesBefore) updatedCount += 1
      }
    })
    if (updatedCount > 0) get().markDirty()
    return updatedCount
  },
})

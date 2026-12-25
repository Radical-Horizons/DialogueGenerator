/** Mécaniques d'une réponse (test, conditions, effets, deltas) et d'une réplique (condition, flag). */
import type { StateCreator } from 'zustand'
import type { ChoiceMechanicsField, GraphState, NodeMechanicsField } from '../types/graphState'
import { editChoiceList, keepSelectionOnSurvivors } from '../../utils/graphChoiceList'
import { choiceHasNonemptyTest } from '../../utils/graphChoiceLabels'
import {
  normalizeMechanicValue,
  normalizeNodeMechanicValue,
  patchChoiceMechanicOnly,
  patchNodeMechanicOnly,
  withChoiceMechanic,
} from '../../utils/graphMechanicPatches'
import { sameValue } from '../../utils/graphNodeDiff'
import { choiceKeyOf } from '../../utils/stableChoiceId'
import { commitFieldEdit, endFieldEditBurst } from '../utils/fieldEditBurst'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type NodeMechanicsSlice = Pick<GraphState, 'updateChoiceMechanics' | 'updateNodeMechanics'>

export const createNodeMechanicsSlice: StateCreator<GraphState, [], [], NodeMechanicsSlice> = (set, get) => ({
  updateChoiceMechanics: (nodeId: string, choiceKey: string, field: ChoiceMechanicsField, value: unknown) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return false
    const choices = (node.data?.choices ?? []) as Array<Record<string, unknown>>
    const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
    if (index < 0) return false
    const next = normalizeMechanicValue(field, value)
    if (sameValue(choices[index][field], next)) return false
    let patch: Partial<GraphState> | null
    if (field !== 'test' && state.document != null) {
      patch = patchChoiceMechanicOnly(nodeId, index, field, next, state)
    } else {
      // Test posé ou retiré : barre, issues et liens suivent, par reprojection.
      patch = editChoiceList(node, state, (holder) => {
        const list = Array.isArray(holder.choices) ? (holder.choices as Record<string, unknown>[]) : []
        holder.choices = list.map((c, i) => (choiceKeyOf(c, i) === choiceKey ? withChoiceMechanic(c, field, next) : c))
      })
      if (patch) patch = keepSelectionOnSurvivors(nodeId, patch, state)
    }
    if (!patch) return false
    if (field === 'test' && choiceHasNonemptyTest(choices[index]) !== (next !== undefined)) {
      // Poser ou retirer un test est un geste à part : jamais fondu dans la frappe qui l'entoure.
      endFieldEditBurst()
      const structural = patch
      runGraphTransaction(get, set, () => structural, { skipSyncDoc: true })
      return true
    }
    // Une rafale sur ce champ de cette réponse = une étape d'undo (comme `updateChoiceText`).
    commitFieldEdit(get, set, `${nodeId}:choice:${choiceKey}:${field}`, patch, false)
    return true
  },

  updateNodeMechanics: (nodeId: string, field: NodeMechanicsField, value: unknown) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return false
    const current = (node.data ?? {})[field]
    const next = normalizeNodeMechanicValue(field, value, current)
    if (next === null || sameValue(current, next)) return false
    // Une rafale sur ce champ de cette réplique = une étape d'undo.
    commitFieldEdit(get, set, `${nodeId}:node:${field}`, patchNodeMechanicOnly(nodeId, field, next, state), false)
    return true
  },
})

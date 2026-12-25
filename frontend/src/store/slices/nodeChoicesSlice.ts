/** Réponses d'une réplique : texte, ajout, retrait, fin voulue. */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
import type { Choice } from '../../types/dialogueNode'
import { editChoiceList, keepSelectionOnSurvivors } from '../../utils/graphChoiceList'
import { choiceHasNonemptyTest, isOpenTarget, type SlotChoice } from '../../utils/graphChoiceLabels'
import { computeNodeUpdate } from '../../utils/graphNodeUpdate'
import { patchChoiceTextOnly, withChoiceText } from '../../utils/graphTextPatches'
import { choiceKeyOf, maxChoicesOf, nextFreeChoiceId } from '../../utils/stableChoiceId'
import { commitFieldEdit, endFieldEditBurst } from '../utils/fieldEditBurst'
import { runGraphTransaction } from '../utils/runGraphTransaction'

export type NodeChoicesSlice = Pick<
  GraphState,
  | 'updateChoiceText'
  | 'addChoice'
  | 'removeChoice'
  | 'setChoiceIntendedEnd'
>

export const createNodeChoicesSlice: StateCreator<GraphState, [], [], NodeChoicesSlice> = (set, get) => ({
  updateChoiceText: (nodeId: string, choiceKey: string, text: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return
    const choices = (node.data?.choices ?? []) as Array<Choice & { choiceId?: string }>
    const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
    if (index < 0 || (choices[index].text ?? '') === text) return
    const patch =
      state.document != null
        ? patchChoiceTextOnly(nodeId, index, choiceKey, text, state)
        : computeNodeUpdate(
            node,
            { data: { ...node.data, choices: withChoiceText(choices, index, text) } },
            state
          )
    // Clé propre à la réponse : une autre réponse, ou la réplique, ouvre une autre étape d'undo.
    commitFieldEdit(get, set, `${nodeId}:choice:${choiceKey}:text`, patch, false)
  },

  addChoice: (nodeId: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return null
    const choices = (node.data?.choices ?? []) as unknown[]
    if (choices.length >= maxChoicesOf(node.data)) return null
    let choiceId = ''
    const patch = editChoiceList(node, state, (holder) => {
      const list = Array.isArray(holder.choices) ? holder.choices : []
      // Ids du document et des données du nœud : aucun doublon, même avec une réponse sans id.
      choiceId = nextFreeChoiceId(nodeId, [...list, ...choices])
      const next = holder.nextNode
      // 2a : la première réponse d'une réplique prend sa suite écrite, rien ne se détache.
      const inheritsNext = list.length === 0 && typeof next === 'string' && next.trim() !== ''
      holder.choices = [...list, { choiceId, text: '', targetNode: inheritsNext ? next : 'END' }]
      if (list.length === 0) delete holder.nextNode
    })
    if (!patch || !choiceId) return null
    // Une étape à elle : la frappe qui suit, même dans le champ d'avant, en ouvre une autre.
    endFieldEditBurst()
    runGraphTransaction(get, set, () => patch, { skipSyncDoc: true })
    return choiceId
  },

  removeChoice: (nodeId: string, choiceKey: string) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return false
    const choices = (node.data?.choices ?? []) as unknown[]
    if (!choices.some((c, i) => choiceKeyOf(c, i) === choiceKey)) return false
    const patch = editChoiceList(node, state, (holder) => {
      const list = Array.isArray(holder.choices) ? holder.choices : []
      // La suite de la réponse reste dans le graphe, détachée ; l'undo la raccroche.
      const kept = list.filter((c, i) => choiceKeyOf(c, i) !== choiceKey)
      // 3a : la dernière réponse partie, la carte redevient « SUITE → » (sans suite écrite).
      if (kept.length > 0) holder.choices = kept
      else delete holder.choices
    })
    if (!patch) return false
    endFieldEditBurst()
    runGraphTransaction(get, set, (current) => keepSelectionOnSurvivors(nodeId, patch, current), {
      skipSyncDoc: true,
    })
    return true
  },

  setChoiceIntendedEnd: (nodeId: string, choiceKey: string, intended: boolean) => {
    const state = get()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node || node.type !== 'dialogueNode') return false
    const choices = (node.data?.choices ?? []) as SlotChoice[]
    const choice = choices.find((c, i) => choiceKeyOf(c, i) === choiceKey)
    if (!choice || (choice.intendedEnd === true) === intended) return false
    // Une cible vers une carte disparue compte comme « à écrire » (story 20.8, lot A).
    const leadsToCard =
      !isOpenTarget(choice.targetNode) && state.nodes.some((n) => n.id === choice.targetNode)
    if (intended && (choiceHasNonemptyTest(choice) || leadsToCard)) return false
    const patch = editChoiceList(node, state, (holder) => {
      const list = Array.isArray(holder.choices) ? (holder.choices as Record<string, unknown>[]) : []
      holder.choices = list.map((c, i) => {
        if (choiceKeyOf(c, i) !== choiceKey) return c
        const { intendedEnd: _previous, ...rest } = c
        void _previous
        // La cible reste `END` : c'est ce que le jeu lit comme une fin.
        return intended ? { ...rest, targetNode: 'END', intendedEnd: true } : rest
      })
    })
    if (!patch) return false
    endFieldEditBurst()
    runGraphTransaction(get, set, () => patch, { skipSyncDoc: true })
    return true
  },
})

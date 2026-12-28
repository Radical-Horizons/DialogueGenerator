/**
 * Store Zustand pour gérer les règles de sélection de contexte (Story 3.4).
 */
import { create } from 'zustand'
import * as contextAPI from '../api/context'
import type { ContextRule, CreateRuleRequest } from '../types/api'
import { failureMessage } from '../types/errors'

interface ContextRulesState {
  rules: ContextRule[]
  selectedDialogueType: string
  source: 'specific' | 'fallback_global'
  isLoading: boolean
  /** Liste illisible : se relit. */
  loadError: string | null
  /** Geste refusé ou perdu : se refait par son propre bouton. */
  error: string | null

  loadRulesByDialogueType: (dialogueType: string) => Promise<void>
  createRule: (request: CreateRuleRequest) => Promise<void>
  toggleRule: (ruleId: string) => Promise<void>
  /** Ré-ordonne les règles selon l'ordre fourni (liste d'IDs) en assignant priority=index+1. */
  reorderRules: (orderedIds: string[]) => Promise<void>
  deleteRule: (ruleId: string) => Promise<void>
}

export const useContextRulesStore = create<ContextRulesState>((set, get) => ({
  rules: [],
  selectedDialogueType: 'salutation',
  source: 'fallback_global',
  isLoading: false,
  loadError: null,
  error: null,

  loadRulesByDialogueType: async (dialogueType: string) => {
    set({ isLoading: true, error: null, selectedDialogueType: dialogueType })
    try {
      const response = await contextAPI.getRulesByDialogueType(dialogueType)
      set({ rules: response.rules, source: response.source, isLoading: false, loadError: null })
    } catch (err) {
      const message = failureMessage('Règles illisibles', err)
      set({ isLoading: false, rules: [], loadError: message })
    }
  },

  createRule: async (request: CreateRuleRequest) => {
    set({ error: null })
    try {
      const created = await contextAPI.createRule(request)
      set(state => ({ rules: [...state.rules, created] }))
    } catch (err) {
      const message = failureMessage('Règle non créée', err)
      set({ error: message })
    }
  },

  toggleRule: async (ruleId: string) => {
    const rule = get().rules.find(r => r.id === ruleId)
    if (!rule) return
    set({ error: null })
    try {
      const updated = await contextAPI.updateRule(ruleId, { enabled: !rule.enabled })
      set(state => ({
        rules: state.rules.map(r => (r.id === ruleId ? updated : r)),
      }))
    } catch (err) {
      const message = failureMessage('Règle non modifiée', err)
      set({ error: message })
    }
  },

  reorderRules: async (orderedIds: string[]) => {
    const { rules } = get()
    // Optimistic update: réordonne localement immédiatement
    const idToRule = new Map(rules.map(r => [r.id, r]))
    const nextRules = orderedIds.map(id => idToRule.get(id)).filter((r): r is ContextRule => r != null)
    set({ rules: nextRules, error: null })

    try {
      // Persiste le nouvel ordre (priority = position 1-based)
      await Promise.all(
        orderedIds.map((id, idx) => contextAPI.updateRule(id, { priority: idx + 1 }))
      )
    } catch (err) {
      // Rollback : restaure l'ordre original si l'API échoue
      set({ rules, error: failureMessage('Ordre non enregistré', err) })
    }
  },

  deleteRule: async (ruleId: string) => {
    set({ error: null })
    try {
      await contextAPI.deleteRule(ruleId)
      set(state => ({ rules: state.rules.filter(r => r.id !== ruleId) }))
    } catch (err) {
      const message = failureMessage('Règle non supprimée', err)
      set({ error: message })
    }
  },
}))

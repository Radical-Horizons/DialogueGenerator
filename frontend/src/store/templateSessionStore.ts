/**
 * Template appliqué à la scène ouverte : ses règles d'abandon de contexte valent pour les
 * générations suivantes, son identité part au journal des appels. En mémoire, effacé quand un
 * autre dialogue se charge.
 */
import { create } from 'zustand'
import type { ContextDroppingRules } from '../types/graph'

interface TemplateSessionState {
  /** `null` : règles du serveur. */
  contextDroppingRulesOverlay: ContextDroppingRules | null
  setContextDroppingRulesOverlay: (rules: ContextDroppingRules | null) => void
  contextDroppingWarning: string | null
  setContextDroppingWarning: (message: string | null) => void
  appliedTemplateId: string | null
  appliedTemplateName: string | null
  setAppliedTemplate: (id: string, name: string) => void
  clearTemplateSession: () => void
}

const NO_TEMPLATE = {
  contextDroppingRulesOverlay: null,
  contextDroppingWarning: null,
  appliedTemplateId: null,
  appliedTemplateName: null,
}

export const useTemplateSessionStore = create<TemplateSessionState>((set) => ({
  ...NO_TEMPLATE,
  setContextDroppingRulesOverlay: (rules) => set({ contextDroppingRulesOverlay: rules }),
  setContextDroppingWarning: (message) => set({ contextDroppingWarning: message }),
  setAppliedTemplate: (id, name) => set({ appliedTemplateId: id, appliedTemplateName: name }),
  clearTemplateSession: () => set(NO_TEMPLATE),
}))

/** Champs du journal des appels ; absents sans template appliqué. */
export function getAppliedTemplateLogFields(): {
  template_id?: string
  template_name?: string
} {
  const { appliedTemplateId, appliedTemplateName } = useTemplateSessionStore.getState()
  if (!appliedTemplateId) {
    return {}
  }
  return {
    template_id: appliedTemplateId,
    ...(appliedTemplateName ? { template_name: appliedTemplateName } : {}),
  }
}

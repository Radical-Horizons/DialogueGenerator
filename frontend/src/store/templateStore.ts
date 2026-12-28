/**
 * Store Zustand pour la liste et le CRUD des templates custom.
 */
import { create } from 'zustand'
import type { PrebuiltTemplate, Template, TemplateCreate, TemplateUpdate } from '../types/template'
import {
  createTemplateApi,
  deleteTemplateApi,
  listPrebuiltTemplatesApi,
  listTemplatesApi,
  updateTemplateApi,
} from '../api/templates'
import { failureMessage } from '../types/errors'

export interface TemplateWriteOutcome {
  warnings: string[]
  /** Template tel que le serveur l'a écrit (historique compris) ; absent à la création. */
  template?: Template
}

interface TemplateStore {
  templates: Template[]
  prebuiltTemplates: PrebuiltTemplate[]
  isLoading: boolean
  prebuiltLoading: boolean
  /** Liste illisible. Un échec d'écriture est dit par l'écran qui l'a demandée. */
  error: string | null
  prebuiltError: string | null
  loadTemplates: () => Promise<void>
  loadPrebuiltTemplates: () => Promise<void>
  createTemplate: (templateData: TemplateCreate) => Promise<TemplateWriteOutcome>
  updateTemplate: (id: string, updateData: TemplateUpdate) => Promise<TemplateWriteOutcome>
  deleteTemplate: (id: string) => Promise<void>
  reset: () => void
}

/** Invalide les GET liste concurrentes (load vs load / reset / delete). */
let listRequestSeq = 0
let prebuiltListSeq = 0

function upsertTemplate(list: Template[], incoming: Template): Template[] {
  const index = list.findIndex((item) => item.id === incoming.id)
  if (index === -1) {
    return [...list, incoming]
  }
  const next = [...list]
  next[index] = incoming
  return next
}

/** Conserve les creates in-flight ; le serveur gagne pour les ids déjà listés. */
function mergeTemplateLists(server: Template[], local: Template[]): Template[] {
  const serverIds = new Set(server.map((item) => item.id))
  let next = [...server]
  for (const item of local) {
    if (serverIds.has(item.id)) {
      continue
    }
    // Un template d'un collègue (`team`) disparaît quand le serveur ne le renvoie
    // plus : son propriétaire l'a repassé en privé. Ne pas confondre `relation`,
    // calculée pour l'acteur courant, avec le statut persisté `visibility`.
    if (item.relation === 'team') {
      continue
    }
    next = upsertTemplate(next, item)
  }
  return next
}

export const useTemplateStore = create<TemplateStore>((set) => ({
  templates: [],
  prebuiltTemplates: [],
  isLoading: false,
  prebuiltLoading: false,
  error: null,
  prebuiltError: null,

  loadTemplates: async () => {
    const seq = ++listRequestSeq
    set({ isLoading: true, error: null })
    try {
      const templates = await listTemplatesApi()
      if (seq !== listRequestSeq) {
        return
      }
      set((state) => ({
        templates: mergeTemplateLists(templates, state.templates),
        isLoading: false,
      }))
    } catch (error) {
      if (seq !== listRequestSeq) {
        return
      }
      set({
        error: failureMessage('Templates illisibles', error),
        isLoading: false,
      })
    }
  },

  loadPrebuiltTemplates: async () => {
    const seq = ++prebuiltListSeq
    set({ prebuiltLoading: true, prebuiltError: null })
    try {
      const prebuiltTemplates = await listPrebuiltTemplatesApi()
      if (seq !== prebuiltListSeq) {
        return
      }
      set({ prebuiltTemplates, prebuiltError: null, prebuiltLoading: false })
    } catch (error) {
      if (seq !== prebuiltListSeq) {
        return
      }
      set({
        prebuiltError: failureMessage('Templates fournis illisibles', error),
        prebuiltLoading: false,
      })
    }
  },

  createTemplate: async (templateData: TemplateCreate) => {
    set({ isLoading: true })
    try {
      const created = await createTemplateApi(templateData)
      const { warnings, ...newTemplate } = created
      set((state) => ({
        templates: upsertTemplate(state.templates, newTemplate),
        isLoading: false,
      }))
      return { warnings }
    } catch (error) {
      set({ isLoading: false })
      throw error
    }
  },

  updateTemplate: async (id, updateData) => {
    set({ isLoading: true })
    try {
      const updated = await updateTemplateApi(id, updateData)
      const { warnings, ...template } = updated
      set((state) => ({
        templates: upsertTemplate(state.templates, template),
        isLoading: false,
      }))
      return { warnings, template }
    } catch (error) {
      set({ isLoading: false })
      throw error
    }
  },

  deleteTemplate: async (id) => {
    set({ isLoading: true })
    try {
      await deleteTemplateApi(id)
      listRequestSeq += 1
      set((state) => ({
        templates: state.templates.filter((item) => item.id !== id),
        isLoading: false,
      }))
    } catch (error) {
      set({ isLoading: false })
      throw error
    }
  },

  reset: () => {
    listRequestSeq += 1
    prebuiltListSeq += 1
    set({
      templates: [],
      prebuiltTemplates: [],
      isLoading: false,
      prebuiltLoading: false,
      error: null,
      prebuiltError: null,
    })
  },
}))

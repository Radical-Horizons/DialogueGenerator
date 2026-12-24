/**
 * Store Zustand pour gérer la configuration des champs de contexte.
 */
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import * as configAPI from '../api/config'
import { CONTEXT_TOKENS_LIMITS } from '../constants'
import {
  queueUserSettingUpdate,
  registerContextSettingsAdapter,
  USER_SETTING_STORAGE_KEYS,
} from '../hooks/useUserSettingsSync'
import { getErrorMessage } from '../types/errors'

function clampContextTokenBudget(value: number): number {
  const n = Number.isFinite(value) ? Math.round(value) : CONTEXT_TOKENS_LIMITS.DEFAULT
  return Math.min(CONTEXT_TOKENS_LIMITS.MAX, Math.max(CONTEXT_TOKENS_LIMITS.MIN, n))
}

const MAX_OPTIMIZATION_PINS = 200
const FIELD_DEFAULTS_VERSION = 2

function clampOptimizationPins(keys: string[]): string[] {
  const uniq = [...new Set(keys.map((k) => k.trim()).filter(Boolean))]
  return uniq.slice(0, MAX_OPTIMIZATION_PINS)
}

function clampProxyThreshold(n: number): number {
  const x = Number.isFinite(n) ? Math.round(n) : 50
  return Math.min(100, Math.max(1, x))
}

function isEnabledFlag(value: boolean | string | undefined): boolean {
  return value === true || value === 'true'
}

function getAllAvailableFieldPaths(fields: Record<string, FieldInfo> | undefined): string[] {
  return Object.keys(fields ?? {})
}

export interface FieldInfo {
  path: string
  label: string
  type: string
  depth: number
  frequency: number
  suggested: boolean
  category?: string | null
  importance?: string | null
  /** API / JSON peuvent renvoyer des booléens ou des chaînes `"true"`. */
  is_metadata?: boolean | string
  is_essential?: boolean | string
  is_unique?: boolean  // Si le champ est unique (n'apparaît que dans une seule fiche)
  is_in_config?: boolean  // Si le champ est référencé dans context_config.json
  is_valid?: boolean  // Si le champ existe réellement dans les données GDD
}

export interface ContextFieldsResponse {
  element_type: string
  fields: Record<string, FieldInfo>
  total: number
  unique_fields_by_item?: Record<string, Record<string, string>>  // item_name -> {path: label}
}

export interface ContextFieldSuggestionsResponse {
  element_type: string
  context?: string | null
  suggested_fields: string[]
}

export interface ContextPreviewResponse {
  preview: string
  tokens: number
}

interface ContextConfigState {
  // Configuration des champs par type d'élément
  fieldConfigs: Record<string, string[]>  // element_type -> selected fields
  
  // Champs essentiels (toujours sélectionnés, non désélectionnables)
  essentialFields: Record<string, string[]>  // element_type -> essential field paths

  // Types dont la sélection par défaut a déjà été appliquée ou modifiée par l'utilisateur
  fieldDefaultsInitialized: Record<string, boolean>
  fieldDefaultsVersion: number
  
  // Mode d'organisation
  organization: 'default' | 'narrative' | 'minimal'
  
  // Champs disponibles détectés
  availableFields: Record<string, Record<string, FieldInfo>>
  
  // Champs uniques regroupés par fiche
  uniqueFieldsByItem: Record<string, Record<string, Record<string, string>>>  // element_type -> item_name -> {path: label}
  
  // Suggestions par type d'élément
  suggestions: Record<string, string[]>
  
  // État de chargement
  isLoading: boolean
  error: string | null
  
  // Actions
  setFieldConfig: (elementType: string, fields: string[]) => void
  toggleField: (elementType: string, fieldPath: string) => void
  selectAllFields: (elementType: string) => void
  selectEssentialFields: (elementType: string) => void
  selectEssentialMetadataFields: (elementType: string) => void
  setOrganization: (mode: 'default' | 'narrative' | 'minimal') => void
  detectFields: (elementType: string) => Promise<void>
  loadSuggestions: (elementType: string, context?: string) => Promise<void>
  loadDefaultConfig: () => Promise<void>
  resetToDefault: () => void
  initializeWithAllFields: () => void
  getPreview: (
    selectedElements: Record<string, string[]>,
    sceneInstruction: string,
    maxTokens?: number
  ) => Promise<ContextPreviewResponse>
  clearError: () => void

  /** Budget tokens sélection GDD (FR20) — source de vérité pour max_context_tokens côté génération */
  contextTokenBudgetMax: number
  setContextTokenBudgetMax: (value: number) => void

  /** FR21 — clés « type:nom » à ne pas réduire en premier (max 200 côté API) */
  contextOptimizationPinnedKeys: string[]
  setContextOptimizationPinnedKeys: (keys: string[]) => void
  contextOptimizationStrategy: 'conservative' | 'aggressive'
  setContextOptimizationStrategy: (s: 'conservative' | 'aggressive') => void
  /** Seuil d’avertissement proxy pré-génération (1–100) */
  contextOptimizationProxyThreshold: number
  setContextOptimizationProxyThreshold: (n: number) => void
}

const defaultFieldConfigs: Record<string, string[]> = {
  character: [],
  location: [],
  item: [],
  species: [],
  community: [],
}

const STORAGE_KEY = 'context_config_store'

export const useContextConfigStore = create<ContextConfigState>()(
  persist(
    (set, get) => ({
      fieldConfigs: { ...defaultFieldConfigs },
      essentialFields: {},
      fieldDefaultsInitialized: {},
      fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
      organization: 'default',
      availableFields: {},
      uniqueFieldsByItem: {},
      suggestions: {},
      isLoading: false,
      error: null,
      contextTokenBudgetMax: CONTEXT_TOKENS_LIMITS.DEFAULT,
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,

      setContextTokenBudgetMax: (value) => {
        set({ contextTokenBudgetMax: clampContextTokenBudget(value) })
      },

      setContextOptimizationPinnedKeys: (keys) => {
        set({ contextOptimizationPinnedKeys: clampOptimizationPins(keys) })
      },
      setContextOptimizationStrategy: (s) => {
        set({ contextOptimizationStrategy: s })
      },
      setContextOptimizationProxyThreshold: (n) => {
        set({ contextOptimizationProxyThreshold: clampProxyThreshold(n) })
      },

  setFieldConfig: (elementType, fields) => {
    set((state) => {
      const newFieldConfigs = {
        ...state.fieldConfigs,
        [elementType]: fields,
      }
      return {
        fieldConfigs: newFieldConfigs,
        fieldDefaultsInitialized: {
          ...state.fieldDefaultsInitialized,
          [elementType]: true,
        },
      }
    })
  },

  toggleField: (elementType, fieldPath) => {
    set((state) => {
      // Ne pas permettre la désélection des champs essentiels du contexte narratif
      // (mais laisser désélectionner les métadonnées essentielles)
      const availableFieldsForType = state.availableFields[elementType] || {}
      const fieldInfo = availableFieldsForType[fieldPath]
      const isEssential = isEnabledFlag(fieldInfo?.is_essential)
      const isMetadata = isEnabledFlag(fieldInfo?.is_metadata)
      if (isEssential && !isMetadata) {
        // Champ essentiel du contexte narratif, ne pas permettre la désélection
        return state
      }
      
      const currentFields = state.fieldConfigs[elementType] || []
      const isSelected = currentFields.includes(fieldPath)
      const newFieldConfigs = {
        ...state.fieldConfigs,
        [elementType]: isSelected
          ? currentFields.filter((f) => f !== fieldPath)
          : [...currentFields, fieldPath],
      }
      return {
        fieldConfigs: newFieldConfigs,
        fieldDefaultsInitialized: {
          ...state.fieldDefaultsInitialized,
          [elementType]: true,
        },
      }
    })
  },

  selectAllFields: (elementType) => {
    set((state) => {
      const availableFieldsForType = state.availableFields[elementType] || {}
      const allFieldPaths = getAllAvailableFieldPaths(availableFieldsForType)
      const essentialFieldsForType = state.essentialFields[elementType] || []
      
      // Sélectionner tous les champs (les essentiels sont toujours inclus)
      const newFieldConfigs = {
        ...state.fieldConfigs,
        [elementType]: [...new Set([...essentialFieldsForType, ...allFieldPaths])],
      }
      return {
        fieldConfigs: newFieldConfigs,
        fieldDefaultsInitialized: {
          ...state.fieldDefaultsInitialized,
          [elementType]: true,
        },
      }
    })
  },

  selectEssentialFields: (elementType) => {
    set((state) => {
      // Récupérer les champs essentiels du CONTEXTE NARRATIF depuis availableFields
      // (is_essential=true && is_metadata=false)
      const availableFieldsForType = state.availableFields[elementType] || {}
      const essentialFieldsFromDetection = Object.entries(availableFieldsForType)
        .filter(([, fieldInfo]: [string, FieldInfo]) => {
          const isEssential = isEnabledFlag(fieldInfo.is_essential)
          const isMetadata = isEnabledFlag(fieldInfo.is_metadata)
          return isEssential && !isMetadata
        })
        .map(([path]) => path)
      
      // Si aucun champ essentiel détecté, utiliser ceux du store comme fallback
      const essentialFieldsForType = essentialFieldsFromDetection.length > 0
        ? essentialFieldsFromDetection
        : (state.essentialFields[elementType] || [])
      
      // Sélectionner uniquement les champs essentiels du contexte narratif
      const newFieldConfigs = {
        ...state.fieldConfigs,
        [elementType]: [...essentialFieldsForType],
      }
      return {
        fieldConfigs: newFieldConfigs,
        fieldDefaultsInitialized: {
          ...state.fieldDefaultsInitialized,
          [elementType]: true,
        },
      }
    })
  },

  selectEssentialMetadataFields: (elementType) => {
    set((state) => {
      // Récupérer les champs essentiels des MÉTADONNÉES depuis availableFields
      // (is_essential=true && is_metadata=true)
      const availableFieldsForType = state.availableFields[elementType] || {}
      const essentialMetadataFields = Object.entries(availableFieldsForType)
        .filter(([, fieldInfo]: [string, FieldInfo]) => {
          const isEssential = isEnabledFlag(fieldInfo.is_essential)
          const isMetadata = isEnabledFlag(fieldInfo.is_metadata)
          return isEssential && isMetadata
        })
        .map(([path]) => path)

      const newFieldConfigs = {
        ...state.fieldConfigs,
        [elementType]: [...essentialMetadataFields],
      }
      return {
        fieldConfigs: newFieldConfigs,
        fieldDefaultsInitialized: {
          ...state.fieldDefaultsInitialized,
          [elementType]: true,
        },
      }
    })
  },

  setOrganization: (mode) => {
    set({ organization: mode })
  },

  detectFields: async (elementType) => {
    set({ isLoading: true, error: null })
    
    try {
      // Invalider le cache pour ce type d'élément pour forcer une nouvelle détection
      try {
        await configAPI.invalidateContextFieldsCache(elementType)
      } catch (err) {
        console.warn(`Impossible d'invalider le cache pour ${elementType}:`, err)
      }
      
      const response = await configAPI.getContextFields(elementType)

      set((state) => {
        const newAvailableFields = {
          ...state.availableFields,
          [elementType]: response.fields,
        }
        
        const newUniqueFieldsByItem = {
          ...state.uniqueFieldsByItem,
          [elementType]: response.unique_fields_by_item || {},
        }
        
        const currentFields = state.fieldConfigs[elementType] || []
        const shouldApplyAllFieldsDefault =
          state.fieldDefaultsInitialized[elementType] !== true && currentFields.length === 0
        const newFieldConfigs = shouldApplyAllFieldsDefault
          ? {
              ...state.fieldConfigs,
              [elementType]: getAllAvailableFieldPaths(response.fields),
            }
          : state.fieldConfigs

        const newFieldDefaultsInitialized = shouldApplyAllFieldsDefault
          ? {
              ...state.fieldDefaultsInitialized,
              [elementType]: true,
            }
          : state.fieldDefaultsInitialized

        return {
          availableFields: newAvailableFields,
          uniqueFieldsByItem: newUniqueFieldsByItem,
          fieldConfigs: newFieldConfigs,
          fieldDefaultsInitialized: newFieldDefaultsInitialized,
          isLoading: false,
        }
      })
    } catch (err) {
      const errorMessage = getErrorMessage(err, 'Erreur lors de la détection des champs')
      set({ error: errorMessage, isLoading: false })
      throw err
    }
  },

  loadSuggestions: async (elementType, context) => {
    try {
      const response = await configAPI.getFieldSuggestions(elementType, context)
      
      set((state) => ({
        suggestions: {
          ...state.suggestions,
          [elementType]: response.suggested_fields,
        },
      }))
    } catch (err) {
      console.error('Erreur lors du chargement des suggestions:', err)
      // Ne pas bloquer si les suggestions échouent
    }
  },

  loadDefaultConfig: async () => {
    try {
      const response = await configAPI.getDefaultFieldConfig()
      const state = get()
      
      // Toujours mettre à jour essentialFields
      set({
        essentialFields: response.essential_fields,
      })
      
      const elementTypes = ['character', 'location', 'item', 'species', 'community'] as const
      const elementTypesToInitialize = elementTypes.filter((elementType) => {
        const currentFields = state.fieldConfigs[elementType] || []
        return state.fieldDefaultsInitialized[elementType] !== true && currentFields.length === 0
      })

      if (elementTypesToInitialize.length > 0) {
        // Si un type n'a jamais été configuré, initialiser avec "tous les champs" par défaut.
        const allFieldsDetected: Record<string, string[]> = {}
        const newAvailableFields: Record<string, Record<string, FieldInfo>> = {}
        const initializedDefaults: Record<string, boolean> = {}

        // Détecter les champs en parallèle pour les types encore non initialisés.
        const results = await Promise.allSettled(
          elementTypesToInitialize.map((elementType) =>
            configAPI.getContextFields(elementType).then((fieldsResponse) => ({ elementType, fieldsResponse }))
          )
        )

        for (let i = 0; i < results.length; i++) {
          const elementType = elementTypesToInitialize[i]
          const result = results[i]
          if (result.status === 'fulfilled') {
            const { fieldsResponse } = result.value
            newAvailableFields[elementType] = fieldsResponse.fields
            const allFieldPaths = getAllAvailableFieldPaths(fieldsResponse.fields)
            const essentialFieldsForType = response.essential_fields[elementType] || []
            allFieldsDetected[elementType] = [...new Set([...essentialFieldsForType, ...allFieldPaths])]
            initializedDefaults[elementType] = true
          } else {
            console.warn(`Impossible de détecter les champs pour ${elementType}:`, result.reason)
            allFieldsDetected[elementType] = response.default_fields[elementType] || []
            initializedDefaults[elementType] = true
          }
        }

        // Mettre à jour le store avec les champs détectés et disponibles
        set((state) => ({
          fieldConfigs: {
            ...state.fieldConfigs,
            ...allFieldsDetected,
          },
          fieldDefaultsInitialized: {
            ...state.fieldDefaultsInitialized,
            ...initializedDefaults,
          },
          availableFields: {
            ...state.availableFields,
            ...newAvailableFields,
          },
        }))
      }
    } catch (err) {
      console.error('Erreur lors du chargement de la config par défaut:', err)
      // Ne pas bloquer si le chargement échoue
    }
  },

  initializeWithAllFields: () => {
    const state = get()
    const elementTypes = ['character', 'location', 'item', 'species', 'community']
    const allFieldsConfig: Record<string, string[]> = {}
    const initializedDefaults: Record<string, boolean> = {}
    
    for (const elementType of elementTypes) {
      const availableFieldsForType = state.availableFields[elementType] || {}
      const allFieldPaths = getAllAvailableFieldPaths(availableFieldsForType)
      const essentialFieldsForType = state.essentialFields[elementType] || []
      
      // Sélectionner tous les champs (essentiels + tous les autres)
      allFieldsConfig[elementType] = [...new Set([...essentialFieldsForType, ...allFieldPaths])]
      initializedDefaults[elementType] = true
    }
    
    set({
      fieldConfigs: allFieldsConfig,
      fieldDefaultsInitialized: {
        ...state.fieldDefaultsInitialized,
        ...initializedDefaults,
      },
      fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
    })
  },

  resetToDefault: () => {
    const state = get()
    // Réinitialiser avec tous les champs disponibles (incluant les essentiels si connus)
    const resetFieldConfigs: Record<string, string[]> = { ...defaultFieldConfigs }
    const resetDefaultsInitialized: Record<string, boolean> = {}
    const elementTypes = ['character', 'location', 'item', 'species', 'community']

    for (const elementType of elementTypes) {
      const allFieldPaths = getAllAvailableFieldPaths(state.availableFields[elementType])
      resetFieldConfigs[elementType] = allFieldPaths
      resetDefaultsInitialized[elementType] = allFieldPaths.length > 0
    }

    for (const [elementType, fields] of Object.entries(state.essentialFields)) {
      resetFieldConfigs[elementType] = [...new Set([...fields, ...(resetFieldConfigs[elementType] || [])])]
      resetDefaultsInitialized[elementType] = resetFieldConfigs[elementType].length > 0
    }
    
    set({
      fieldConfigs: resetFieldConfigs,
      fieldDefaultsInitialized: resetDefaultsInitialized,
      fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
      organization: 'default',
      contextTokenBudgetMax: CONTEXT_TOKENS_LIMITS.DEFAULT,
      contextOptimizationPinnedKeys: [],
      contextOptimizationStrategy: 'conservative',
      contextOptimizationProxyThreshold: 50,
    })
  },

  getPreview: async (selectedElements, sceneInstruction, maxTokens = 70000) => {
    const state = get()
    
    try {
      // Inclure les champs essentiels dans la config
      const fieldConfigsWithEssential: Record<string, string[]> = {}
      for (const [elementType, fields] of Object.entries(state.fieldConfigs)) {
        const essential = state.essentialFields[elementType] || []
        fieldConfigsWithEssential[elementType] = [...new Set([...essential, ...fields])]
      }
      
      const response = await configAPI.previewContext({
        selected_elements: selectedElements,
        field_configs: fieldConfigsWithEssential,
        organization_mode: state.organization,
        scene_instruction: sceneInstruction,
        max_tokens: maxTokens,
      })
      
      return response
    } catch (err) {
      const errorMessage = getErrorMessage(err, 'Erreur lors de la prévisualisation')
      set({ error: errorMessage })
      throw err
    }
  },

  clearError: () => {
    set({ error: null })
  },
    }),
    {
      name: STORAGE_KEY,
      // Ne persister que fieldConfigs et organization, pas les autres états temporaires
      partialize: (state) => ({
        fieldConfigs: state.fieldConfigs,
        fieldDefaultsInitialized: state.fieldDefaultsInitialized,
        fieldDefaultsVersion: state.fieldDefaultsVersion,
        organization: state.organization,
        contextTokenBudgetMax: state.contextTokenBudgetMax,
        contextOptimizationPinnedKeys: state.contextOptimizationPinnedKeys,
        contextOptimizationStrategy: state.contextOptimizationStrategy,
        contextOptimizationProxyThreshold: state.contextOptimizationProxyThreshold,
      }),
      // Toujours reconstituer les clés attendues (même si le localStorage ne les contient pas)
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<ContextConfigState> | undefined
        const persistedFieldConfigs = persisted?.fieldConfigs ?? {}
        const persistedVersion = persisted?.fieldDefaultsVersion
        const shouldMigrateFieldDefaults = persistedVersion !== FIELD_DEFAULTS_VERSION
        const persistedDefaultsInitialized =
          !shouldMigrateFieldDefaults
            ? { ...(persisted?.fieldDefaultsInitialized ?? {}) }
            : {}
        if (!shouldMigrateFieldDefaults) {
          for (const [elementType, fields] of Object.entries(persistedFieldConfigs)) {
            if (fields.length > 0) {
              persistedDefaultsInitialized[elementType] = true
            }
          }
        }
        const budget =
          persisted?.contextTokenBudgetMax !== undefined
            ? clampContextTokenBudget(persisted.contextTokenBudgetMax)
            : currentState.contextTokenBudgetMax
        const pins =
          persisted?.contextOptimizationPinnedKeys !== undefined
            ? clampOptimizationPins(persisted.contextOptimizationPinnedKeys)
            : currentState.contextOptimizationPinnedKeys
        const strat =
          persisted?.contextOptimizationStrategy === 'aggressive' ||
          persisted?.contextOptimizationStrategy === 'conservative'
            ? persisted.contextOptimizationStrategy
            : currentState.contextOptimizationStrategy
        const pthr =
          persisted?.contextOptimizationProxyThreshold !== undefined
            ? clampProxyThreshold(persisted.contextOptimizationProxyThreshold)
            : currentState.contextOptimizationProxyThreshold
        return {
          ...currentState,
          ...persisted,
          fieldConfigs: shouldMigrateFieldDefaults
            ? { ...defaultFieldConfigs }
            : { ...defaultFieldConfigs, ...persistedFieldConfigs },
          fieldDefaultsInitialized: persistedDefaultsInitialized,
          fieldDefaultsVersion: FIELD_DEFAULTS_VERSION,
          contextTokenBudgetMax: budget,
          contextOptimizationPinnedKeys: pins,
          contextOptimizationStrategy: strat,
          contextOptimizationProxyThreshold: pthr,
        }
      },
    }
  )
)

function persistedContextConfig(state: ContextConfigState): Record<string, unknown> {
  return {
    fieldConfigs: state.fieldConfigs,
    fieldDefaultsInitialized: state.fieldDefaultsInitialized,
    fieldDefaultsVersion: state.fieldDefaultsVersion,
    organization: state.organization,
    contextTokenBudgetMax: state.contextTokenBudgetMax,
    contextOptimizationPinnedKeys: state.contextOptimizationPinnedKeys,
    contextOptimizationStrategy: state.contextOptimizationStrategy,
    contextOptimizationProxyThreshold: state.contextOptimizationProxyThreshold,
  }
}

registerContextSettingsAdapter({
  readLocal: () => {
    const raw = localStorage.getItem(USER_SETTING_STORAGE_KEYS.context)
    if (raw === null) return undefined
    try {
      const persisted = JSON.parse(raw) as { state?: unknown }
      return persisted.state
    } catch {
      return undefined
    }
  },
  waitForLocalRehydrate: () => {
    const api = useContextConfigStore.persist
    if (api.hasHydrated()) return Promise.resolve()
    return new Promise((resolve) => {
      const unsub = api.onFinishHydration(() => {
        unsub()
        resolve()
      })
    })
  },
  hydrate: (value) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return
    const incoming = value as Partial<ContextConfigState>
    useContextConfigStore.setState((current) => ({
      ...current,
      ...incoming,
      fieldConfigs: incoming.fieldConfigs ?? current.fieldConfigs,
      fieldDefaultsInitialized:
        incoming.fieldDefaultsInitialized ?? current.fieldDefaultsInitialized,
      fieldDefaultsVersion:
        incoming.fieldDefaultsVersion ?? current.fieldDefaultsVersion,
      organization: incoming.organization ?? current.organization,
      contextTokenBudgetMax:
        incoming.contextTokenBudgetMax ?? current.contextTokenBudgetMax,
      contextOptimizationPinnedKeys:
        incoming.contextOptimizationPinnedKeys ?? current.contextOptimizationPinnedKeys,
      contextOptimizationStrategy:
        incoming.contextOptimizationStrategy ?? current.contextOptimizationStrategy,
      contextOptimizationProxyThreshold:
        incoming.contextOptimizationProxyThreshold ??
        current.contextOptimizationProxyThreshold,
    }))
  },
})

useContextConfigStore.subscribe((state, previousState) => {
  const current = persistedContextConfig(state)
  const previous = persistedContextConfig(previousState)
  if (JSON.stringify(current) !== JSON.stringify(previous)) {
    queueUserSettingUpdate('context', 'config', current)
  }
})


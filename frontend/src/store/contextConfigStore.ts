/**
 * Champs de contexte à envoyer avec une génération, par type de fiche, et règles d'optimisation du
 * contexte. Gardés sur le poste et dans le compte (`utils/contextConfigSettings`).
 */
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import * as configAPI from '../api/config'
import type { ContextPreviewResponse, FieldInfo } from '../types/contextFields'
import { failureMessage } from '../types/errors'
import { essentialPathsOf, isEnabledFlag, sentFieldConfigs, withEssentials } from '../utils/contextFields'
import { safeStorage } from '../utils/safeStorage'
import { USER_SETTING_STORAGE_KEYS } from '../utils/userSettingsRegistry'
import { queueUserSettingUpdate, registerContextSettingsAdapter } from '../utils/userSettingsSync'
import {
  clampOptimizationPins,
  clampProxyThreshold,
  CONTEXT_ELEMENT_TYPES,
  defaultContextSettings,
  keptContextSettings,
  mergeContextSettings,
  type ContextOptimizationStrategy,
  type ContextOrganization,
  type KeptContextSettings,
} from './utils/contextConfigSettings'

interface ContextConfigState extends KeptContextSettings {
  /** Champs essentiels du serveur, par type : toujours envoyés. */
  essentialFields: Record<string, string[]>
  /** Champs détectés dans le GDD : type → chemin → champ. */
  availableFields: Record<string, Record<string, FieldInfo>>
  /** Champs propres à une seule fiche : type → nom de la fiche → chemin → libellé. */
  uniqueFieldsByItem: Record<string, Record<string, Record<string, string>>>
  suggestions: Record<string, string[]>
  isLoading: boolean
  /** Échec de détection, par type de fiche ; levé quand ce type est lu. */
  fieldErrors: Record<string, string>

  /** Coche ou décoche un champ ; un essentiel du contexte narratif reste coché. */
  toggleField: (elementType: string, fieldPath: string) => void
  selectAllFields: (elementType: string) => void
  selectEssentialFields: (elementType: string) => void
  selectEssentialMetadataFields: (elementType: string) => void
  setOrganization: (mode: ContextOrganization) => void
  detectFields: (elementType: string) => Promise<void>
  loadSuggestions: (elementType: string, context?: string) => Promise<void>
  loadDefaultConfig: () => Promise<void>
  resetToDefault: () => void
  getPreview: (
    selectedElements: Record<string, string[]>,
    sceneInstruction: string,
    maxTokens?: number
  ) => Promise<ContextPreviewResponse>
  setContextOptimizationPinnedKeys: (keys: string[]) => void
  setContextOptimizationStrategy: (strategy: ContextOptimizationStrategy) => void
  setContextOptimizationProxyThreshold: (percent: number) => void
}

type FieldSelection = Pick<KeptContextSettings, 'fieldConfigs' | 'fieldDefaultsInitialized'>
type ChosenFields = FieldSelection & Pick<KeptContextSettings, 'narrowedFields'>

/** Sélection d'un type ; choisie une fois, plus aucun défaut ne la remplace. */
const withSelection = (state: FieldSelection, elementType: string, paths: string[]): FieldSelection => ({
  fieldConfigs: { ...state.fieldConfigs, [elementType]: paths },
  fieldDefaultsInitialized: { ...state.fieldDefaultsInitialized, [elementType]: true },
})

/** Sélection faite par l'auteur : tout coché, la fiche part entière, champs ajoutés plus tard compris. */
const chooseFields = (state: ContextConfigState, elementType: string, paths: string[]): ChosenFields => {
  const known = Object.keys(state.availableFields[elementType] ?? {})
  const narrowed = known.length === 0 || known.some((path) => !paths.includes(path))
  return {
    ...withSelection(state, elementType, paths),
    narrowedFields: { ...state.narrowedFields, [elementType]: narrowed },
  }
}

const omit = (errors: Record<string, string>, elementType: string) =>
  Object.fromEntries(Object.entries(errors).filter(([key]) => key !== elementType))

const awaitsDefaults = (state: FieldSelection, elementType: string): boolean =>
  state.fieldDefaultsInitialized[elementType] !== true && !state.fieldConfigs[elementType]?.length

export const useContextConfigStore = create<ContextConfigState>()(
  persist(
    (set, get) => ({
      ...defaultContextSettings(),
      essentialFields: {},
      availableFields: {},
      uniqueFieldsByItem: {},
      suggestions: {},
      isLoading: false,
      fieldErrors: {},

      setContextOptimizationPinnedKeys: (keys) =>
        set({ contextOptimizationPinnedKeys: clampOptimizationPins(keys) }),
      setContextOptimizationStrategy: (strategy) => set({ contextOptimizationStrategy: strategy }),
      setContextOptimizationProxyThreshold: (percent) =>
        set({ contextOptimizationProxyThreshold: clampProxyThreshold(percent) }),
      setOrganization: (mode) => set({ organization: mode }),

      toggleField: (elementType, fieldPath) =>
        set((state) => {
          const field = state.availableFields[elementType]?.[fieldPath]
          if (isEnabledFlag(field?.is_essential) && !isEnabledFlag(field?.is_metadata)) return state
          const selected = state.fieldConfigs[elementType] ?? []
          return chooseFields(
            state,
            elementType,
            selected.includes(fieldPath)
              ? selected.filter((path) => path !== fieldPath)
              : [...selected, fieldPath],
          )
        }),

      selectAllFields: (elementType) =>
        set((state) => {
          const paths = Object.keys(state.availableFields[elementType] ?? {})
          return {
            ...withSelection(state, elementType, withEssentials(state.essentialFields[elementType], paths)),
            narrowedFields: { ...state.narrowedFields, [elementType]: false },
          }
        }),

      selectEssentialFields: (elementType) =>
        set((state) => {
          const detected = essentialPathsOf(state.availableFields[elementType] ?? {}, false)
          const essential = detected.length > 0 ? detected : (state.essentialFields[elementType] ?? [])
          return chooseFields(state, elementType, [...essential])
        }),

      selectEssentialMetadataFields: (elementType) =>
        set((state) =>
          chooseFields(state, elementType, essentialPathsOf(state.availableFields[elementType] ?? {}, true)),
        ),

      detectFields: async (elementType) => {
        set({ isLoading: true })
        try {
          try {
            await configAPI.invalidateContextFieldsCache(elementType)
          } catch (err) {
            console.warn(`Impossible d'invalider le cache pour ${elementType}:`, err)
          }
          const { fields, unique_fields_by_item } = await configAPI.getContextFields(elementType)
          set((state) => ({
            fieldErrors: omit(state.fieldErrors, elementType),
            availableFields: { ...state.availableFields, [elementType]: fields },
            uniqueFieldsByItem: { ...state.uniqueFieldsByItem, [elementType]: unique_fields_by_item || {} },
            ...(awaitsDefaults(state, elementType) && withSelection(state, elementType, Object.keys(fields))),
            isLoading: false,
          }))
        } catch (err) {
          set((state) => ({
            fieldErrors: { ...state.fieldErrors, [elementType]: failureMessage('Champs non détectés', err) },
            isLoading: false,
          }))
          throw err
        }
      },

      // Un échec ne bloque rien : la liste s'affiche sans suggestion.
      loadSuggestions: async (elementType, context) => {
        try {
          const response = await configAPI.getFieldSuggestions(elementType, context)
          set((state) => ({
            suggestions: { ...state.suggestions, [elementType]: response.suggested_fields },
          }))
        } catch (err) {
          console.error('Erreur lors du chargement des suggestions:', err)
        }
      },

      loadDefaultConfig: async () => {
        try {
          const { essential_fields, default_fields } = await configAPI.getDefaultFieldConfig()
          const toInitialize = CONTEXT_ELEMENT_TYPES.filter((elementType) => awaitsDefaults(get(), elementType))
          set({ essentialFields: essential_fields })
          if (toInitialize.length === 0) return

          const results = await Promise.allSettled(
            toInitialize.map((elementType) => configAPI.getContextFields(elementType)),
          )
          let selection: FieldSelection = get()
          const availableFields = { ...get().availableFields }
          let { fieldErrors } = get()
          toInitialize.forEach((elementType, i) => {
            const result = results[i]
            let paths = default_fields[elementType] || []
            if (result.status === 'fulfilled') {
              availableFields[elementType] = result.value.fields
              fieldErrors = omit(fieldErrors, elementType)
              paths = withEssentials(essential_fields[elementType], Object.keys(result.value.fields))
            } else {
              console.warn(`Impossible de détecter les champs pour ${elementType}:`, result.reason)
            }
            selection = withSelection(selection, elementType, paths)
          })
          set({ ...selection, availableFields, fieldErrors })
        } catch (err) {
          console.error('Erreur lors du chargement de la config par défaut:', err)
        }
      },

      resetToDefault: () => {
        const { availableFields, essentialFields } = get()
        const elementTypes = [...new Set([...CONTEXT_ELEMENT_TYPES, ...Object.keys(essentialFields)])]
        const fieldConfigs = Object.fromEntries(
          elementTypes.map((elementType) => [
            elementType,
            withEssentials(essentialFields[elementType], Object.keys(availableFields[elementType] ?? {})),
          ]),
        )
        set({
          ...defaultContextSettings(),
          fieldConfigs,
          fieldDefaultsInitialized: Object.fromEntries(
            Object.entries(fieldConfigs).map(([elementType, paths]) => [elementType, paths.length > 0]),
          ),
        })
      },

      getPreview: async (selectedElements, sceneInstruction, maxTokens = 70000) => {
        const { organization } = get()
        return configAPI.previewContext({
          selected_elements: selectedElements,
          field_configs: sentFieldConfigs(get()),
          organization_mode: organization,
          scene_instruction: sceneInstruction,
          max_tokens: maxTokens,
        })
      },
    }),
    {
      name: USER_SETTING_STORAGE_KEYS.context,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => keptContextSettings(state),
      merge: (persisted, current) => mergeContextSettings(persisted, current),
    }
  )
)

registerContextSettingsAdapter({
  hydrate: (value) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return
    const kept = Object.fromEntries(
      Object.entries(value).filter(([, setting]) => setting !== null && setting !== undefined),
    )
    useContextConfigStore.setState((state) => mergeContextSettings(kept, state))
  },
})

useContextConfigStore.subscribe((state, previousState) => {
  const current = keptContextSettings(state)
  if (JSON.stringify(current) !== JSON.stringify(keptContextSettings(previousState))) {
    queueUserSettingUpdate('context', 'config', current)
  }
})

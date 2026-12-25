/**
 * Réglages du compte gardés aussi sur ce poste : une entrée par réglage. La synchronisation
 * (`userSettingsSync.ts`) ne fait que parcourir cette table — copie de la valeur du serveur, envoi
 * d'une valeur locale absente du compte, effacement quand un autre compte se connecte. Ajouter un
 * réglage, c'est ajouter une entrée.
 */
import type { UserSettingsNamespace } from '../api/userSettings'
import { safeStorage } from './safeStorage'

export const USER_SETTING_STORAGE_KEYS = {
  context: 'context_config_store',
  authorProfile: 'dialogue_generator_saved_author_profile',
  slopDetection: 'dialogueGenerator.aiSlopDetection.v1',
  sceneGeneration: 'dialogueGenerator.sceneGeneration.v1',
  appearance: 'dialogueGenerator.appearance.v1',
} as const

export interface UserSettingEntry {
  namespace: UserSettingsNamespace
  /** Clé dans l'espace du serveur. */
  key: string
  storageKey: string
  /** Valeur de ce poste, au format du serveur ; `undefined` si rien n'y est gardé. */
  read: () => unknown | undefined
  /** Range la valeur du serveur sur ce poste ; une forme inattendue est ignorée. */
  write: (value: unknown) => void
}

/** Accès au store du contexte, qui range lui-même sa copie locale (`persist` de Zustand). */
export interface ContextSettingsAdapter {
  hydrate: (value: unknown) => void
  waitForLocalRehydrate?: () => Promise<void>
}

let contextAdapter: ContextSettingsAdapter | null = null
/** Valeur du serveur arrivée avant que le store du contexte soit chargé. */
let pendingContextHydration: unknown | undefined

/** Pose l'accès au store du contexte et rend la valeur qui l'attendait, s'il y en a une. */
export function attachContextSettingsAdapter(adapter: ContextSettingsAdapter): unknown | undefined {
  contextAdapter = adapter
  const pending = pendingContextHydration
  pendingContextHydration = undefined
  return pending
}

export function forgetPendingContextHydration(): void {
  pendingContextHydration = undefined
}

export async function waitForContextRehydrate(): Promise<void> {
  await contextAdapter?.waitForLocalRehydrate?.()
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readJson(storageKey: string): unknown | undefined {
  const raw = safeStorage.getItem(storageKey)
  if (raw === null) return undefined
  try {
    return JSON.parse(raw) as unknown
  } catch {
    return undefined
  }
}

function jsonSetting<N extends UserSettingsNamespace, K extends string>(
  namespace: N,
  key: K,
  storageKey: string,
) {
  return {
    namespace,
    key,
    storageKey,
    read: (): unknown | undefined => readJson(storageKey),
    write: (value: unknown): void => {
      if (isPlainObject(value)) safeStorage.setItem(storageKey, JSON.stringify(value))
    },
  }
}

export const USER_SETTINGS_REGISTRY = [
  {
    namespace: 'context',
    key: 'config',
    storageKey: USER_SETTING_STORAGE_KEYS.context,
    // Dans le stockage, pas dans le store : il ne se charge qu'avec Réglages ou le tiroir Contexte.
    read: () => {
      const persisted = readJson(USER_SETTING_STORAGE_KEYS.context)
      return isPlainObject(persisted) ? persisted.state : undefined
    },
    write: (value: unknown) => {
      if (contextAdapter) contextAdapter.hydrate(value)
      else pendingContextHydration = value
    },
  },
  {
    namespace: 'generation',
    key: 'author_profile',
    storageKey: USER_SETTING_STORAGE_KEYS.authorProfile,
    read: () => safeStorage.getItem(USER_SETTING_STORAGE_KEYS.authorProfile) ?? undefined,
    write: (value: unknown) => {
      if (typeof value === 'string') safeStorage.setItem(USER_SETTING_STORAGE_KEYS.authorProfile, value)
    },
  },
  jsonSetting('generation', 'slop_detection', USER_SETTING_STORAGE_KEYS.slopDetection),
  jsonSetting('generation', 'scene_generation', USER_SETTING_STORAGE_KEYS.sceneGeneration),
  jsonSetting('interface', 'appearance', USER_SETTING_STORAGE_KEYS.appearance),
] as const satisfies readonly UserSettingEntry[]

export type UserSettingKey = (typeof USER_SETTINGS_REGISTRY)[number]['key']

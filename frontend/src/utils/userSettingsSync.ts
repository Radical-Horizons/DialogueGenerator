/**
 * Orchestration de la source de vérité serveur pour les préférences utilisateur.
 */
import type { UserResponse } from '../types/api'
import {
  getAllUserSettings,
  putUserSettingsNamespace,
  type AllUserSettings,
  type UserSettingsMap,
  type UserSettingsNamespace,
} from '../api/userSettings'
import { safeStorage } from './safeStorage'
import {
  attachContextSettingsAdapter,
  forgetPendingContextHydration,
  USER_SETTINGS_REGISTRY,
  waitForContextRehydrate,
  type ContextSettingsAdapter,
  type UserSettingKey,
} from './userSettingsRegistry'

/** Trace le dernier compte synchronisé pour éviter une migrate cross-account. */
export const SETTINGS_OWNER_STORAGE_KEY = 'dialogue_generator_settings_owner'

const NAMESPACES = ['context', 'generation', 'interface'] as const
type HydrationListener = (settings: AllUserSettings) => void

const DEBOUNCE_MS = 500
const listeners = new Set<HydrationListener>()
const pendingUpdates: Partial<Record<UserSettingsNamespace, UserSettingsMap>> = {}
const debounceTimers: Partial<
  Record<UserSettingsNamespace, ReturnType<typeof setTimeout>>
> = {}
let activeAccountId: string | null = null
let hydrationInProgress = false
let syncGeneration = 0
/** Réglages envoyés pendant la lecture du compte : ce qu'elle rend pour eux date d'avant. */
let savedDuringRead: Array<[UserSettingsNamespace, UserSettingKey]> = []

/** À appeler par un store qui envoie lui-même son réglage, une fois la copie locale écrite. */
export function noteUserSettingSaved(namespace: UserSettingsNamespace, key: UserSettingKey): void {
  savedDuringRead.push([namespace, key])
}

export function isUserSettingsSyncEligible(user: UserResponse | null): user is UserResponse {
  return Boolean(user && user.role !== 'guest')
}

export function registerContextSettingsAdapter(adapter: ContextSettingsAdapter): void {
  const pending = attachContextSettingsAdapter(adapter)
  if (pending === undefined) return
  hydrationInProgress = true
  adapter.hydrate(pending)
  hydrationInProgress = false
}

export function subscribeUserSettingsHydration(
  listener: HydrationListener,
): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function cacheServerSettings(settings: AllUserSettings): void {
  for (const entry of USER_SETTINGS_REGISTRY) {
    const value = settings[entry.namespace]?.[entry.key]
    if (value !== undefined) entry.write(value)
  }
}

function canMigrateLocalSettings(userId: string): boolean {
  const owner = safeStorage.getItem(SETTINGS_OWNER_STORAGE_KEY)
  return owner === null || owner === userId
}

function clearForeignAccountLocalCaches(userId: string): void {
  const owner = safeStorage.getItem(SETTINGS_OWNER_STORAGE_KEY)
  if (owner === null || owner === userId) return
  for (const entry of USER_SETTINGS_REGISTRY) safeStorage.removeItem(entry.storageKey)
}

async function migrateMissingSettings(
  userId: string,
  server: AllUserSettings,
): Promise<void> {
  if (!canMigrateLocalSettings(userId)) return
  const missingByNamespace: AllUserSettings = {}
  for (const { namespace, key, read } of USER_SETTINGS_REGISTRY) {
    if (server[namespace]?.[key] !== undefined) continue
    const localValue = read()
    if (localValue === undefined) continue
    missingByNamespace[namespace] ??= {}
    missingByNamespace[namespace]![key] = localValue
  }
  for (const namespace of NAMESPACES) {
    const payload = missingByNamespace[namespace]
    if (!payload) continue
    try {
      await putUserSettingsNamespace(namespace, payload)
    } catch (error) {
      console.warn(`Migration des préférences ${namespace} impossible:`, error)
    }
  }
}

function flushPendingUpdatesBestEffort(accountId: string | null): void {
  for (const namespace of NAMESPACES) {
    const timer = debounceTimers[namespace]
    if (timer) clearTimeout(timer)
    delete debounceTimers[namespace]
    const update = pendingUpdates[namespace]
    delete pendingUpdates[namespace]
    if (!update || !accountId) continue
    void putUserSettingsNamespace(namespace, update).catch((error: unknown) => {
      console.warn(`Flush des préférences ${namespace} impossible:`, error)
    })
  }
}

export async function synchronizeUserSettings(user: UserResponse): Promise<void> {
  if (!isUserSettingsSyncEligible(user)) {
    resetUserSettingsSync()
    return
  }
  const generation = ++syncGeneration
  activeAccountId = user.id
  hydrationInProgress = true
  try {
    await waitForContextRehydrate()
    if (generation !== syncGeneration || activeAccountId !== user.id) return
    clearForeignAccountLocalCaches(user.id)
    savedDuringRead = []
    const server = await getAllUserSettings()
    if (generation !== syncGeneration || activeAccountId !== user.id) return
    for (const [namespace, key] of savedDuringRead) delete server[namespace]?.[key]
    cacheServerSettings(server)
    for (const listener of listeners) listener(server)
    await migrateMissingSettings(user.id, server)
    if (generation !== syncGeneration || activeAccountId !== user.id) return
    safeStorage.setItem(SETTINGS_OWNER_STORAGE_KEY, user.id)
  } catch (error) {
    console.warn('Synchronisation des préférences utilisateur impossible:', error)
    if (generation === syncGeneration) {
      activeAccountId = null
    }
  } finally {
    if (generation === syncGeneration) {
      hydrationInProgress = false
    }
  }
}

export function queueUserSettingUpdate(
  namespace: UserSettingsNamespace,
  key: UserSettingKey,
  value: unknown,
): void {
  if (!activeAccountId || hydrationInProgress) return
  pendingUpdates[namespace] = {
    ...(pendingUpdates[namespace] ?? {}),
    [key]: value,
  }
  const existingTimer = debounceTimers[namespace]
  if (existingTimer) clearTimeout(existingTimer)
  debounceTimers[namespace] = setTimeout(() => {
    const update = pendingUpdates[namespace]
    delete pendingUpdates[namespace]
    delete debounceTimers[namespace]
    if (!update || !activeAccountId) return
    void putUserSettingsNamespace(namespace, update).catch((error: unknown) => {
      console.warn(`Sauvegarde des préférences ${namespace} impossible:`, error)
      pendingUpdates[namespace] = {
        ...(pendingUpdates[namespace] ?? {}),
        ...update,
      }
    })
  }, DEBOUNCE_MS)
}

export function resetUserSettingsSync(): void {
  syncGeneration += 1
  const accountId = activeAccountId
  flushPendingUpdatesBestEffort(accountId)
  activeAccountId = null
  hydrationInProgress = false
  forgetPendingContextHydration()
}

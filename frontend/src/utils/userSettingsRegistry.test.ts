import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAllUserSettings, putUserSettingsNamespace } from '../api/userSettings'
import type { UserResponse } from '../types/api'
import { USER_SETTING_STORAGE_KEYS, USER_SETTINGS_REGISTRY } from './userSettingsRegistry'
import {
  registerContextSettingsAdapter,
  resetUserSettingsSync,
  SETTINGS_OWNER_STORAGE_KEY,
  synchronizeUserSettings,
} from './userSettingsSync'

vi.mock('../api/userSettings', () => ({
  getAllUserSettings: vi.fn(),
  putUserSettingsNamespace: vi.fn(),
}))

const writer: UserResponse = { id: 'writer-id', username: 'writer', role: 'writer', is_active: true }
const entries = USER_SETTINGS_REGISTRY.map((entry) => [`${entry.namespace}.${entry.key}`, entry] as const)
const sampleFor = (key: string): unknown => (key === 'author_profile' ? 'Voix du compte' : { valeur: key })

describe('table des réglages du compte', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(putUserSettingsNamespace).mockResolvedValue({})
    localStorage.clear()
    resetUserSettingsSync()
    registerContextSettingsAdapter({
      // Même enveloppe que `persist` de Zustand.
      hydrate: (value) =>
        localStorage.setItem(USER_SETTING_STORAGE_KEYS.context, JSON.stringify({ state: value, version: 0 })),
    })
  })

  it('une clé locale et une clé serveur par réglage', () => {
    expect(new Set(USER_SETTINGS_REGISTRY.map((e) => e.storageKey)).size).toBe(USER_SETTINGS_REGISTRY.length)
    expect(new Set(entries.map(([name]) => name)).size).toBe(USER_SETTINGS_REGISTRY.length)
  })

  it.each(entries)('%s : effacé quand un autre compte se connecte', async (_name, entry) => {
    localStorage.setItem(SETTINGS_OWNER_STORAGE_KEY, 'autre-compte')
    localStorage.setItem(entry.storageKey, '"valeur de l’autre"')
    vi.mocked(getAllUserSettings).mockResolvedValue({})

    await synchronizeUserSettings(writer)

    expect(localStorage.getItem(entry.storageKey)).toBeNull()
    expect(localStorage.getItem(SETTINGS_OWNER_STORAGE_KEY)).toBe(writer.id)
  })

  it.each(entries)('%s : la valeur du compte se relit sur ce poste', async (_name, entry) => {
    const sample = sampleFor(entry.key)
    vi.mocked(getAllUserSettings).mockResolvedValue({ [entry.namespace]: { [entry.key]: sample } })

    await synchronizeUserSettings(writer)

    expect(entry.read()).toEqual(sample)
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  it.each(entries)('%s : absent du compte, la copie de ce poste y part', async (_name, entry) => {
    const sample = sampleFor(entry.key)
    entry.write(sample)
    vi.mocked(getAllUserSettings).mockResolvedValue({})

    await synchronizeUserSettings(writer)

    expect(putUserSettingsNamespace).toHaveBeenCalledExactlyOnceWith(entry.namespace, { [entry.key]: sample })
  })

  it.each(entries.filter(([name]) => name !== 'context.config'))(
    '%s : une valeur du compte de forme inattendue laisse la copie locale',
    (_name, entry) => {
      const sample = sampleFor(entry.key)
      entry.write(sample)
      entry.write(42)
      entry.write(null)
      expect(entry.read()).toEqual(sample)
    },
  )
})

it('store du contexte pas encore chargé : la copie de ce poste part quand même au compte', async () => {
  vi.resetModules()
  localStorage.clear()
  const api = await import('../api/userSettings')
  const sync = await import('./userSettingsSync')
  vi.mocked(api.getAllUserSettings).mockReset().mockResolvedValue({})
  vi.mocked(api.putUserSettingsNamespace).mockReset().mockResolvedValue({})
  const config = { organization: 'narrative' }
  localStorage.setItem(USER_SETTING_STORAGE_KEYS.context, JSON.stringify({ state: config, version: 0 }))

  await sync.synchronizeUserSettings(writer)

  expect(api.putUserSettingsNamespace).toHaveBeenCalledExactlyOnceWith('context', { config })
})

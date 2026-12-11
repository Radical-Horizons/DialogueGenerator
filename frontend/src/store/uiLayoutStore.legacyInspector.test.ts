/**
 * Story 20.5, lot D — drapeau `legacyInspector` et compteur d'ouvertures de l'édition de nœud ;
 * éteint par défaut depuis 20.9 lot C.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LEGACY_INSPECTOR_OPENS_STORAGE_KEY,
  LEGACY_INSPECTOR_STORAGE_KEY,
  readLegacyInspectorOpens,
  useUiLayoutStore,
} from './uiLayoutStore'

async function freshStore() {
  vi.resetModules()
  const mod = await import('./uiLayoutStore')
  return mod.useUiLayoutStore
}

describe('uiLayoutStore — legacyInspector (20.5, lot D)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('faux par défaut (20.9 lot C)', async () => {
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(false)
  })

  it("vrai quand `ui.legacyInspector = '1'` est posé avant le chargement", async () => {
    window.localStorage.setItem(LEGACY_INSPECTOR_STORAGE_KEY, '1')
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(true)
  })

  it.each(['0', 'true', 'oui', ''])("toute autre valeur (%j) le laisse éteint", async (value) => {
    window.localStorage.setItem(LEGACY_INSPECTOR_STORAGE_KEY, value)
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(false)
  })

  it('stockage illisible : faux, sans erreur', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(false)
  })

  it("setLegacyInspector écrit '1' puis retire la clé", () => {
    useUiLayoutStore.getState().setLegacyInspector(true)
    expect(window.localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY)).toBe('1')
    expect(useUiLayoutStore.getState().legacyInspector).toBe(true)
    useUiLayoutStore.getState().setLegacyInspector(false)
    expect(window.localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY)).toBeNull()
    expect(useUiLayoutStore.getState().legacyInspector).toBe(false)
  })

  it('compteur : count + 1 et lastOpenedAt en ISO', () => {
    expect(readLegacyInspectorOpens()).toEqual({ count: 0, lastOpenedAt: null })
    useUiLayoutStore.getState().recordLegacyInspectorOpen()
    useUiLayoutStore.getState().recordLegacyInspectorOpen()
    const stored = JSON.parse(window.localStorage.getItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY) ?? '{}')
    expect(stored.count).toBe(2)
    expect(new Date(stored.lastOpenedAt).toISOString()).toBe(stored.lastOpenedAt)
  })

  it('compteur corrompu : repart de zéro', () => {
    window.localStorage.setItem(LEGACY_INSPECTOR_OPENS_STORAGE_KEY, '{pas du json')
    useUiLayoutStore.getState().recordLegacyInspectorOpen()
    expect(readLegacyInspectorOpens()?.count).toBe(1)
  })

  it('stockage indisponible : aucune erreur', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    expect(() => useUiLayoutStore.getState().recordLegacyInspectorOpen()).not.toThrow()
    vi.mocked(Storage.prototype.getItem).mockReturnValue(null)
    expect(() => useUiLayoutStore.getState().recordLegacyInspectorOpen()).not.toThrow()
  })
})

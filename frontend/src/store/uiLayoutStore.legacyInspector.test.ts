/**
 * Story 20.15 — réglage « Ancien éditeur » (`legacyInspector`, `ui.legacyInspector`) : masqué
 * par défaut, sur ce poste seulement ; le compteur d'ouvertures (20.5 lot D) est retiré.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as uiLayoutModule from './uiLayoutStore'
import { LEGACY_INSPECTOR_STORAGE_KEY, useUiLayoutStore } from './uiLayoutStore'

async function freshStore() {
  vi.resetModules()
  const mod = await import('./uiLayoutStore')
  return mod.useUiLayoutStore
}

describe('uiLayoutStore — réglage « Ancien éditeur » (20.15)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('R9-1 : masqué par défaut, rien en stockage', async () => {
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(false)
  })

  it("vrai quand `ui.legacyInspector = '1'` est posé avant le chargement", async () => {
    window.localStorage.setItem(LEGACY_INSPECTOR_STORAGE_KEY, '1')
    const store = await freshStore()
    expect(store.getState().legacyInspector).toBe(true)
  })

  it.each(['0', 'true', 'oui', ''])("R6-1 : toute autre valeur (%j) vaut masqué", async (value) => {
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

  it("R9-3 / R9-4 : stockage refusé, le réglage vaut pour la session", () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(() => useUiLayoutStore.getState().setLegacyInspector(true)).not.toThrow()
    expect(useUiLayoutStore.getState().legacyInspector).toBe(true)
    expect(() => useUiLayoutStore.getState().setLegacyInspector(false)).not.toThrow()
    expect(useUiLayoutStore.getState().legacyInspector).toBe(false)
  })

  it("le compteur d'ouvertures est retiré (plus d'usage)", () => {
    expect(uiLayoutModule).not.toHaveProperty('readLegacyInspectorOpens')
    expect(uiLayoutModule).not.toHaveProperty('LEGACY_INSPECTOR_OPENS_STORAGE_KEY')
    expect(useUiLayoutStore.getState()).not.toHaveProperty('recordLegacyInspectorOpen')
  })
})

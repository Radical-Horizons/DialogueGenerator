import { afterEach, describe, expect, it, vi } from 'vitest'
import { safeStorage } from './safeStorage'

const real = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')!

/** Navigateur qui refuse le stockage : la lecture de `localStorage` elle-même lève. */
function refuseStorage(): void {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new DOMException('refusé', 'SecurityError')
    },
  })
}

describe('safeStorage', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(globalThis, 'localStorage', real)
    safeStorage.removeItem('clé')
    localStorage.clear()
  })

  it('stockage accepté : lit, écrit et efface dans le navigateur', () => {
    safeStorage.setItem('clé', 'a')
    expect(localStorage.getItem('clé')).toBe('a')
    expect(safeStorage.getItem('clé')).toBe('a')
    safeStorage.removeItem('clé')
    expect(localStorage.getItem('clé')).toBeNull()
    expect(safeStorage.getItem('clé')).toBeNull()
  })

  it('stockage refusé : la valeur vaut pour la session, sans erreur', () => {
    refuseStorage()
    expect(safeStorage.getItem('clé')).toBeNull()
    safeStorage.setItem('clé', 'a')
    expect(safeStorage.getItem('clé')).toBe('a')
    safeStorage.removeItem('clé')
    expect(safeStorage.getItem('clé')).toBeNull()
  })

  it('écriture refusée (quota) : la nouvelle valeur l’emporte sur l’ancienne, puis se range dès que possible', () => {
    localStorage.setItem('clé', 'ancienne')
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('plein', 'QuotaExceededError')
    })
    safeStorage.setItem('clé', 'nouvelle')
    expect(safeStorage.getItem('clé')).toBe('nouvelle')

    setItem.mockRestore()
    safeStorage.setItem('clé', 'suivante')
    expect(localStorage.getItem('clé')).toBe('suivante')
    expect(safeStorage.getItem('clé')).toBe('suivante')
  })
})

describe('modules lus à l’ouverture de l’app, stockage refusé', () => {
  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', real)
    vi.resetModules()
  })

  it.each([
    ['store/llmStore', () => import('../store/llmStore')],
    ['api/client', () => import('../api/client')],
    ['store/authStore', () => import('../store/authStore')],
    ['store/contextConfigStore', () => import('../store/contextConfigStore')],
    ['store/appearanceStore', () => import('../store/appearanceStore')],
    ['store/sceneHomeStore', () => import('../store/sceneHomeStore')],
  ])('%s se charge', async (_name, load) => {
    vi.resetModules()
    refuseStorage()
    await expect(load()).resolves.toBeDefined()
  })

  it('les options d’export lues au rendu de l’Accueil prennent leur défaut', async () => {
    refuseStorage()
    const batch = await import('./batchExportOptions')
    const download = await import('./downloadExportOptions')
    expect(batch.loadBatchExportOptions()).toEqual(batch.DEFAULT_BATCH_EXPORT_OPTIONS)
    expect(download.loadDownloadExportOptions()).toEqual(download.DEFAULT_DOWNLOAD_EXPORT_OPTIONS)
  })

  it('le modèle prend son défaut et un choix vaut pour la session', async () => {
    vi.resetModules()
    refuseStorage()
    const { useLLMStore } = await import('../store/llmStore')
    expect(useLLMStore.getState().model).toBe('gpt-6.1-terra')
    useLLMStore.getState().setModel('gpt-6-luna')
    useLLMStore.getState().setProvider('openai')
    expect(useLLMStore.getState().model).toBe('gpt-6-luna')
  })
})

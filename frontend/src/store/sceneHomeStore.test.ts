/**
 * Filtres (session) et tri (gardé sur ce poste) de l'Accueil, story 20.26 lot B.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_SCENE_HOME_FILTERS } from '../components/scene/shell/sceneHomeFilters'
import {
  SCENE_HOME_SORT_STORAGE_KEY,
  SCENE_HOME_VIEW_STORAGE_KEY,
  resetSceneHomeStore,
  useSceneHomeStore,
} from './sceneHomeStore'

describe('sceneHomeStore', () => {
  beforeEach(() => {
    localStorage.clear()
    resetSceneHomeStore()
  })
  afterEach(() => {
    localStorage.clear()
  })

  it('tri stocké invalide : récentes d’abord', () => {
    localStorage.setItem(SCENE_HOME_SORT_STORAGE_KEY, 'n-importe-quoi')
    resetSceneHomeStore()
    expect(useSceneHomeStore.getState().sort).toBe('date-desc')
  })

  it('tri gardé sous la clé de l’Accueil ; valeur inconnue ignorée', () => {
    useSceneHomeStore.getState().setSort('size-desc')
    expect(localStorage.getItem(SCENE_HOME_SORT_STORAGE_KEY)).toBe('size-desc')
    useSceneHomeStore.getState().setSort('garbage')
    expect(useSceneHomeStore.getState().sort).toBe('size-desc')
    resetSceneHomeStore()
    expect(useSceneHomeStore.getState().sort).toBe('size-desc')
  })

  it('filtres : patch partiel ; « Retirer les filtres » vide recherche et filtres, garde le tri', () => {
    const store = useSceneHomeStore.getState()
    store.setSort('name-asc')
    store.setFilters({ query: 'eth', pending: true })
    store.setFilters({ authorId: 'u2' })
    expect(useSceneHomeStore.getState().filters).toEqual({
      ...EMPTY_SCENE_HOME_FILTERS,
      query: 'eth',
      pending: true,
      authorId: 'u2',
    })
    useSceneHomeStore.getState().clearFilters()
    expect(useSceneHomeStore.getState().filters).toEqual(EMPTY_SCENE_HOME_FILTERS)
    expect(useSceneHomeStore.getState().sort).toBe('name-asc')
    expect(localStorage.length).toBe(1)
  })

  it('vue : Couvertures par défaut, Liste gardée sur ce poste (story 20.20 lot C)', () => {
    expect(useSceneHomeStore.getState().view).toBe('couvertures')
    useSceneHomeStore.getState().setView('liste')
    expect(localStorage.getItem(SCENE_HOME_VIEW_STORAGE_KEY)).toBe('liste')
    resetSceneHomeStore()
    expect(useSceneHomeStore.getState().view).toBe('liste')
  })

  it('vue illisible ou stockage refusé : Couvertures', () => {
    localStorage.setItem(SCENE_HOME_VIEW_STORAGE_KEY, 'mosaïque')
    resetSceneHomeStore()
    expect(useSceneHomeStore.getState().view).toBe('couvertures')
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    try {
      resetSceneHomeStore()
      expect(useSceneHomeStore.getState().view).toBe('couvertures')
      useSceneHomeStore.getState().setView('liste')
      expect(useSceneHomeStore.getState().view).toBe('liste')
    } finally {
      getItem.mockRestore()
      setItem.mockRestore()
    }
  })
})

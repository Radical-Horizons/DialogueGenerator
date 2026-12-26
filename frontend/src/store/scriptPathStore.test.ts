/**
 * Chemin de la vue Script (story 20.6) : `localStorage` refusé (navigation privée, quota) ne
 * casse rien — lecture vide (chemin par défaut), écriture gardée pour la session.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { readScriptPath, scriptPathStorageKey, useScriptPath, useScriptPathStore } from './scriptPathStore'

describe('scriptPathStore, stockage refusé', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    useScriptPathStore.getState().reset()
  })

  it('lecture et écriture qui lèvent : chemin par défaut, puis chemin de session, sans erreur', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    const { result, rerender } = renderHook(() => useScriptPath('scene-privee'))
    expect(result.current).toEqual([])
    expect(() => useScriptPathStore.getState().setPath('scene-privee', [{ choiceIndex: 1 }])).not.toThrow()
    rerender()
    expect(result.current).toEqual([{ choiceIndex: 1 }])
  })
})

describe('scriptPathStore, passage Graphe → Script (story 20.7, lot B)', () => {
  afterEach(() => {
    useScriptPathStore.getState().reset()
    window.localStorage.removeItem(scriptPathStorageKey('forgeron'))
  })

  it('demande de défilement : scène normalisée, numérotée, effacée seulement par son propre numéro', () => {
    const store = useScriptPathStore.getState()
    store.requestScrollTo('Forgeron.json', 'D')
    const first = useScriptPathStore.getState().scrollRequest
    expect(first).toEqual({ sceneId: 'forgeron', nodeId: 'D', seq: 1 })
    store.requestScrollTo('forgeron', 'C')
    expect(useScriptPathStore.getState().scrollRequest).toMatchObject({ nodeId: 'C', seq: 2 })
    store.clearScrollRequest(1)
    expect(useScriptPathStore.getState().scrollRequest?.seq).toBe(2)
    store.clearScrollRequest(2)
    expect(useScriptPathStore.getState().scrollRequest).toBeNull()
  })

  it('readScriptPath : chemin de session, sinon celui du stockage', () => {
    window.localStorage.setItem(scriptPathStorageKey('forgeron'), JSON.stringify([{ choiceIndex: 2 }]))
    expect(readScriptPath('forgeron')).toEqual([{ choiceIndex: 2 }])
    useScriptPathStore.getState().setPath('forgeron', [{ choiceIndex: 0, outcome: 1 }])
    expect(readScriptPath('forgeron.json')).toEqual([{ choiceIndex: 0, outcome: 1 }])
  })

  it('partie rejouée au-delà d’un renvoi : la réplique relue se garde d’une session à l’autre', () => {
    const played = [{ choiceIndex: 1 }, { choiceIndex: 0, outcome: 2 as const, revisits: 'START' }]
    useScriptPathStore.getState().setPath('forgeron', played)
    useScriptPathStore.getState().reset()
    expect(readScriptPath('forgeron')).toEqual(played)
  })
})

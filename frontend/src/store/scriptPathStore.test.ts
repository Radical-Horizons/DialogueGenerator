/**
 * Chemin de la vue Script (story 20.6) : `localStorage` refusé (navigation privée, quota) ne
 * casse rien — lecture vide (chemin par défaut), écriture gardée pour la session.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useScriptPath, useScriptPathStore } from './scriptPathStore'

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

import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetRetiredPreferences } from './retiredPreferences'

describe('forgetRetiredPreferences', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('efface la clé du réglage « Ancien éditeur » et laisse les autres', () => {
    window.localStorage.setItem('ui.legacyInspector', '1')
    window.localStorage.setItem('ui.sceneResume', '{}')
    forgetRetiredPreferences()
    expect(window.localStorage.getItem('ui.legacyInspector')).toBeNull()
    expect(window.localStorage.getItem('ui.sceneResume')).toBe('{}')
  })

  it('stockage refusé : le démarrage continue', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    expect(() => forgetRetiredPreferences()).not.toThrow()
  })
})

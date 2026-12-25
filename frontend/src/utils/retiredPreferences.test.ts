import { afterEach, describe, expect, it, vi } from 'vitest'
import { forgetRetiredPreferences } from './retiredPreferences'

describe('forgetRetiredPreferences', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.localStorage.clear()
  })

  it('efface les clés des réglages retirés et laisse les autres', () => {
    window.localStorage.setItem('ui.legacyInspector', '1')
    window.localStorage.setItem('generation_draft', '{}')
    window.localStorage.setItem('llm-provider', 'openai')
    window.localStorage.setItem('ui.sceneResume', '{}')
    forgetRetiredPreferences()
    expect(window.localStorage.getItem('ui.legacyInspector')).toBeNull()
    expect(window.localStorage.getItem('generation_draft')).toBeNull()
    expect(window.localStorage.getItem('llm-provider')).toBeNull()
    expect(window.localStorage.getItem('ui.sceneResume')).toBe('{}')
  })

  it('stockage refusé : le démarrage continue', () => {
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    expect(() => forgetRetiredPreferences()).not.toThrow()
  })
})

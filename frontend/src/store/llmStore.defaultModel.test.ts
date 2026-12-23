/**
 * Modèle lu à l'ouverture de l'app : défaut GPT-6.1 Terra (2026-12-23) et passage, une seule
 * fois, de l'ancien défaut Sol enregistré par la migration des anciens slugs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

async function openApp() {
  vi.resetModules()
  const { useLLMStore } = await import('./llmStore')
  return useLLMStore
}

describe('modèle par défaut à l’ouverture', () => {
  beforeEach(() => localStorage.clear())

  it('prend Terra quand rien n’est enregistré', async () => {
    expect((await openApp()).getState().model).toBe('gpt-6.1-terra')
  })

  it('passe une fois l’ancien défaut Sol à Terra, puis respecte un choix de Sol', async () => {
    localStorage.setItem('llm-model', 'gpt-6.2-sol')

    const store = await openApp()
    expect(store.getState().model).toBe('gpt-6.1-terra')
    expect(localStorage.getItem('llm-model')).toBe('gpt-6.1-terra')

    store.getState().setModel('gpt-6.2-sol')
    expect((await openApp()).getState().model).toBe('gpt-6.2-sol')
  })

  it.each([
    ['gpt-6-luna', 'gpt-6-luna'],
    ['gpt-5.6-terra', 'gpt-6.1-terra'],
    ['gpt-5.6-sol', 'gpt-6.2-sol'],
  ])('garde le rôle du modèle enregistré : %s → %s', async (stored, expected) => {
    localStorage.setItem('llm-model', stored)
    expect((await openApp()).getState().model).toBe(expected)
    expect(localStorage.getItem('llm-model')).toBe(expected)
  })
})

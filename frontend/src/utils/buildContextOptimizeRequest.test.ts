import { afterEach, describe, expect, it } from 'vitest'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { buildOptimizeContextRequest } from './buildContextOptimizeRequest'
import { defaultSceneGenerationSettings } from './sceneGenerationSettings'

const settle = (systemPrompt: string | null) =>
  useSceneGenerationSettingsStore.setState({ settings: { ...defaultSceneGenerationSettings(), systemPrompt } })

describe('buildOptimizeContextRequest', () => {
  afterEach(() => settle(null))

  it('mesure le contexte avec le prompt système des Réglages, celui que la génération envoie', () => {
    settle('Écris court.')
    expect(buildOptimizeContextRequest().system_prompt_override).toBe('Écris court.')
  })

  it.each([null, '  '])('laisse le prompt du serveur quand le réglage est vide (%j)', (value) => {
    settle(value)
    expect(buildOptimizeContextRequest().system_prompt_override).toBeUndefined()
  })
})

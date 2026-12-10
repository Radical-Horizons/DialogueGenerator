/** Story 20.8 : « À ÉCRIRE » d'une carte ouvre le panneau de génération, réponse déjà choisie. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'

describe('useGraphToolbar — panneau de génération', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.getState().addNode({
      id: 'START',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: 'START', line: 's', choices: [{ text: '1' }, { text: '2' }] },
    })
  })

  it('issue seule (story 20.8 lot B) : gardée avec la réponse, oubliée à la fermeture', () => {
    const { result } = renderHook(() => useGraphToolbar(vi.fn(), 'dialogue.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1, 'failure'))
    expect(result.current).toMatchObject({ aiGenerationChoiceIndex: 1, aiGenerationOutcome: 'failure' })
    expect(useGraphViewStore.getState().aiGenerationOutcome).toBeNull()
    act(() => result.current.setShowAIGenerationPanel(false))
    expect(result.current.aiGenerationOutcome).toBeNull()
  })

  it('garde la réponse tant que le panneau est ouvert, l’oublie à sa fermeture', () => {
    const { result } = renderHook(() => useGraphToolbar(vi.fn(), 'dialogue.json', false, false))
    act(() => useGraphViewStore.getState().openAIGeneration('START', 1))
    expect(result.current).toMatchObject({ showAIGenerationPanel: true, aiGenerationChoiceIndex: 1 })
    expect(useGraphStore.getState().selectedNodeId).toBe('START')

    act(() => result.current.setShowAIGenerationPanel(false))
    expect(result.current.aiGenerationChoiceIndex).toBeNull()
    act(() => result.current.setShowAIGenerationPanel(true))
    expect(result.current.aiGenerationChoiceIndex).toBeNull()
  })
})

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../store/graphStore'
import { useChoiceDrop } from './useChoiceDrop'
import { loadScene } from '../../testFixtures/loadScene'

vi.mock('../../api/documents')

const DOC = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour.',
      choices: [
        { choiceId: 'reliee', text: 'Réparez.', targetNode: 'N1' },
        { choiceId: 'ouverte', text: 'Partez.', targetNode: 'END' },
      ],
    },
    { id: 'N1', speaker: 'Grish', line: 'Bien.', choices: [] },
  ],
}

function drop(choiceId: string) {
  const { result } = renderHook(() => useChoiceDrop(useGraphStore.getState().nodes))
  act(() =>
    result.current.onChoiceDropOnPane({ x: 0, y: 0 }, { sourceNodeId: 'START', sourceHandleId: `choice:${choiceId}` }),
  )
  return result.current.dropDialog
}

describe('useChoiceDrop — « Générer » au lâcher d’un port dans le vide', () => {
  beforeEach(async () => {
    useGraphStore.getState().resetGraph()
    await loadScene(DOC, 'forge')
  })

  it('réponse sans suite : proposé', () => {
    const dialog = drop('ouverte')
    expect(dialog.isOpen).toBe(true)
    expect(dialog.generateLabel).toBeUndefined()
  })

  it('réponse déjà reliée : absent, le texte payé n’aurait pas de place', () => {
    const dialog = drop('reliee')
    expect(dialog.isOpen).toBe(true)
    expect(dialog.generateLabel).toBeNull()
  })
})

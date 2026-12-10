/**
 * Tests ADR-006 : panneau Détails pousse les champs éditables vers le store à la saisie (debounce ≤ 100 ms).
 * Depuis 18.7, le locuteur se lit seulement : le champ témoin est l'influence d'une réponse.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'
import { ReactFlowProvider } from 'reactflow'

vi.mock('../store/graphStore', () => ({
  useGraphStore: vi.fn(),
}))

vi.mock('../store/contextStore', () => ({
  useContextStore: vi.fn(),
}))

vi.mock('../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [] }),
}))

vi.mock('../api/flags', () => ({
  listFlags: vi.fn().mockResolvedValue({ flags: [], total: 0 }),
}))

vi.mock('../api/context', () => ({
  listCommunities: vi.fn().mockResolvedValue({ communities: [] }),
}))

vi.mock('../components/shared', () => ({
  useToast: () => ({ show: vi.fn() }),
}))

describe('NodeEditorPanel - ADR-006 debounce push to store', () => {
  const mockDialogueNode = {
    id: 'START',
    type: 'dialogueNode' as const,
    data: {
      id: 'START',
      speaker: 'NPC',
      line: 'Hello',
      choices: [{ text: 'Oui', choiceId: 'c0' }] as { text: string; choiceId?: string; targetNode?: string }[],
      nextNode: '',
    },
  }

  const influenceField = () =>
    document.querySelector('input[name="choices.0.influenceDelta"]') as HTMLInputElement

  let updateNodeMock: ReturnType<typeof vi.fn>
  let mockState: ReturnType<typeof useGraphStore>

  beforeEach(() => {
    updateNodeMock = vi.fn()
    mockState = {
      selectedNodeId: 'START',
      nodes: [mockDialogueNode],
      edges: [],
      updateNode: updateNodeMock,
      deleteNode: vi.fn(),
      generateFromNode: vi.fn(),
      isGenerating: false,
      setSelectedNode: vi.fn(),
      setShowDeleteNodeConfirm: vi.fn(),
      createEmptyNode: vi.fn(),
      addNode: vi.fn(),
      connectNodes: vi.fn(),
      disconnectNodes: vi.fn(),
    } as ReturnType<typeof useGraphStore>
    vi.mocked(useGraphStore).mockImplementation(((selector?: (s: unknown) => unknown) => {
      if (typeof selector === 'function') return selector(mockState)
      return mockState
    }) as typeof useGraphStore)
    ;(useGraphStore as { getState: () => typeof mockState }).getState = vi.fn(() => mockState)

    vi.mocked(useContextStore).mockReturnValue({
      selections: {},
    } as ReturnType<typeof useContextStore>)
  })

  it('should push panel input to store after debounce (≤ 100 ms)', async () => {
    render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    )

    await userEvent.clear(influenceField())
    await userEvent.type(influenceField(), '2')

    await waitFor(
      () => {
        expect(updateNodeMock).toHaveBeenCalledWith(
          'START',
          expect.objectContaining({
            data: expect.objectContaining({
              speaker: 'NPC',
              choices: [expect.objectContaining({ text: 'Oui', influenceDelta: 2 })],
            }),
          })
        )
      },
      { timeout: 300 }
    )
  })

  it('réplique en lecture seule (story 18.5b) : valeur du store, aucune saisie, lien vers la scène', () => {
    render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    )

    const line = screen.getByTestId('node-editor-line')
    expect(line).toHaveAttribute('aria-readonly', 'true')
    expect(line).toHaveTextContent(/^Hello$/)
    expect(line).not.toHaveAttribute('data-store-undo')
    expect(screen.getByTestId('node-editor-write-in-scene')).toHaveTextContent('Écrire dans la scène')
    expect(screen.queryByPlaceholderText('Texte du dialogue...')).not.toBeInTheDocument()
  })

  it('flush au démontage : la saisie du panneau part, les textes restent ceux du store', () => {
    const { unmount } = render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    )

    fireEvent.change(influenceField(), { target: { value: '2' } })
    // Écrite dans la scène pendant que le panneau attendait son debounce.
    mockDialogueNode.data.line = 'Saisie in-situ'
    mockDialogueNode.data.speaker = 'Grish'
    unmount()

    expect(updateNodeMock).toHaveBeenCalledWith(
      'START',
      expect.objectContaining({
        data: expect.objectContaining({
          speaker: 'Grish',
          line: 'Saisie in-situ',
          choices: [expect.objectContaining({ influenceDelta: 2 })],
        }),
      })
    )
    mockDialogueNode.data.line = 'Hello'
    mockDialogueNode.data.speaker = 'NPC'
  })
})

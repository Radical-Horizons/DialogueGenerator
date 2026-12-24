/** Fenêtre « Voir le prompt » de la scène : une seule, pilotée par `promptViewerNodeId`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NodePromptViewer } from './NodePromptViewer'
import { getNodePrompt } from '../../api/graph'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'

vi.mock('../../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/graph')>()),
  getNodePrompt: vi.fn(),
}))

const opened = () => useGraphViewStore.getState().promptViewerNodeId

describe('NodePromptViewer', () => {
  beforeEach(() => {
    vi.mocked(getNodePrompt).mockReset().mockResolvedValue({ raw_prompt: 'Prompt entier', is_historical: true })
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: 'forge',
      selectedNodeId: 'START',
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'Grish', line: 'Oui.' } }],
    })
    useGraphViewStore.getState().closePromptViewer()
  })
  afterEach(() => useGraphViewStore.getState().closePromptViewer())

  it('rien tant qu’on ne le demande pas ; puis le prompt ; ÉCHAP ferme et rend le focus à la carte', async () => {
    render(
      <>
        <div className="react-flow__node" data-id="START" tabIndex={0} />
        <NodePromptViewer />
      </>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getNodePrompt).not.toHaveBeenCalled()
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    expect(await screen.findByText('Prompt entier')).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opened()).toBeNull()
    await waitFor(() => expect(document.querySelector('.react-flow__node')).toHaveFocus())
  })

  it('autre dialogue, ou graphe quitté : la fenêtre ne se rouvre pas sur une autre scène', async () => {
    const { unmount } = render(<NodePromptViewer />)
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    await screen.findByText('Prompt entier')
    act(() => useGraphStore.setState({ documentId: 'autre' }))
    expect(opened()).toBeNull()
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    unmount()
    expect(opened()).toBeNull()
  })
})

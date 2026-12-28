/** Fenêtre « Voir le prompt » de la scène : une seule, pilotée par `promptViewerNodeId`. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { GraphCanvas } from './GraphCanvas'
import { registerFocusFallback } from '../../utils/returnFocus'
import { focusSelectedCard } from './focusSelectedCard'
import { NodePromptViewer } from './NodePromptViewer'
import { getNodePrompt } from '../../api/graph'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useAuthStore } from '../../store/authStore'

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
        <div data-testid="scene-graph-pane">
          <div className="react-flow__node" data-id="START" tabIndex={0} />
        </div>
        <NodePromptViewer />
      </>,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getNodePrompt).not.toHaveBeenCalled()
    const unregister = registerFocusFallback(focusSelectedCard)
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    expect(await screen.findByText('Prompt entier')).toBeInTheDocument()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opened()).toBeNull()
    await waitFor(() => expect(document.querySelector('.react-flow__node')).toHaveFocus())
    unregister()
  })

  it('par-dessus le graphe : ni SUPPR, ni RETOUR ARRIÈRE, ni raccourci n’atteignent la carte sélectionnée', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
    const onWindowKey = vi.fn()
    const present = () => useGraphStore.getState().nodes.some((n) => n.id === 'START')
    render(
      <ReactFlowProvider>
        <GraphCanvas />
        <NodePromptViewer />
      </ReactFlowProvider>,
    )
    act(() => useGraphStore.getState().setSelectedNode('START'))
    act(() => useGraphViewStore.getState().openPromptViewer('START'))
    await screen.findByText('Prompt entier')
    window.addEventListener('keydown', onWindowKey)
    try {
      const press = (target: Element, key: string) => {
        fireEvent.keyDown(target, { key, code: key })
        fireEvent.keyUp(target, { key, code: key })
      }
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
      for (const key of ['Delete', 'Backspace', 'p']) press(document.activeElement!, key)
      expect(present()).toBe(true)
      expect(onWindowKey).not.toHaveBeenCalled()
      press(document.activeElement!, 'Escape')
      expect(screen.queryByRole('dialog')).toBeNull()
      // Témoin : fenêtre fermée, la même touche supprime la carte sélectionnée.
      press(document.body, 'Backspace')
      expect(present()).toBe(false)
    } finally {
      window.removeEventListener('keydown', onWindowKey)
      useAuthStore.setState({ user: null })
      vi.unstubAllGlobals()
    }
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

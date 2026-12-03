import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import * as narrowHook from '../hooks/useNarrowInlineSize'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'
import { useGraphStore } from '../store/graphStore'

function mountGraphEditor() {
  vi.spyOn(dialogueLoader, 'useDialogueLoader').mockReturnValue({
    selectedDialogue: null,
    setSelectedDialogue: () => {},
    isLoadingDialogue: false,
    activeDialogueFilename: 'test.json',
    activeDialogueTitle: 'Test',
    hasActiveDialogue: true,
    handleSave: async () => {},
    dialogueListRef: { current: null },
  })

  vi.spyOn(graphToolbar, 'useGraphToolbar').mockReturnValue(
    makeMockGraphToolbar({ showSearchBar: true })
  )
  vi.spyOn(batchOps, 'useBatchOperations').mockReturnValue({
    selectedNodeIdsToDelete: null,
    handleBatchDeleteSelection: () => {},
    handleConfirmBatchDelete: () => {},
    handleCancelBatchDelete: () => {},
    handleBatchTagSelection: () => {},
    handleBatchValidateSelection: async () => {},
    showValidationReportForSelection: false,
    setShowValidationReportForSelection: () => {},
  })

  // First call in GraphEditor: workspace measurement. Return "comfortable" (not narrow).
  vi.spyOn(narrowHook, 'useNarrowInlineSize').mockReturnValue({
    ref: () => {},
    isNarrow: false,
  })

  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <GraphEditor mode="embedded" />
    </QueryClientProvider>
  )
}

describe('GraphEditor - Search mode by container width', () => {
  it('renders canvas overlay search bar only in comfortable', () => {
    mountGraphEditor()
    expect(screen.getByRole('search')).toBeInTheDocument()
  })

  it('annonce un undo dans la région status montée par GraphEditor (story 18.4)', () => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour', choices: [] },
        },
      ],
      edges: [],
    })
    mountGraphEditor()
    const region = screen.getByTestId('graph-history-announcer')
    expect(region).toHaveAttribute('role', 'status')
    expect(region).toHaveTextContent('')
    // Story 18.8 : les régions de l'état d'enregistrement sont montées dans l'éditeur réel.
    expect(screen.getByTestId('graph-save-status-announcer')).toHaveAttribute('role', 'status')
    expect(screen.getByTestId('graph-save-status-alert')).toHaveAttribute('role', 'alert')

    act(() => {
      const node = useGraphStore.getState().nodes[0]
      useGraphStore.getState().updateNode('START', { data: { ...node.data, line: 'Bonjour toi' } })
      useGraphStore.getState().undo()
    })

    expect(region).toHaveTextContent('Annulé : réplique de Grish — « Bonjour »')
  })
})


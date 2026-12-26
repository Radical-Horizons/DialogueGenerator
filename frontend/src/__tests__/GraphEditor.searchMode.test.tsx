import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'

function mountGraphEditor() {
  vi.spyOn(dialogueLoader, 'useDialogueLoader').mockReturnValue({
    isLoadingDialogue: false,
    activeDialogueFilename: 'test.json',
    hasActiveDialogue: true,
  })

  vi.spyOn(graphToolbar, 'useGraphToolbar').mockReturnValue(
    makeMockGraphToolbar({ showSearchBar: true })
  )
  vi.spyOn(batchOps, 'useBatchOperations').mockReturnValue({
    handleBatchDeleteSelection: () => {},
    handleBatchTagSelection: () => {},
    handleBatchValidateSelection: async () => {},
    showValidationReportForSelection: false,
    setShowValidationReportForSelection: () => {},
  })

  const qc = new QueryClient()
  render(
    <QueryClientProvider client={qc}>
      <GraphEditor onShowGraphView={() => {}} />
    </QueryClientProvider>
  )
}

describe('GraphEditor — éléments posés sur le graphe', () => {
  it('« Rech. » ouvert : la barre de recherche s’affiche sur le canvas', () => {
    mountGraphEditor()
    expect(screen.getByRole('search')).toBeInTheDocument()
  })

  it('annonce un undo dans la région status montée par GraphEditor (story 18.4)', () => {
    useGraphStore.getState().resetGraph()
    openScene({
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


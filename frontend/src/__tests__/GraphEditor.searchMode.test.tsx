import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as dialogueLoader from '../hooks/useDialogueLoader'
import * as graphToolbar from '../hooks/useGraphToolbar'
import * as batchOps from '../hooks/useBatchOperations'
import { GraphEditor } from '../components/graph/GraphEditor'
import { makeMockGraphToolbar } from '../testFixtures/graphToolbar'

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
  it('« Rechercher » ouvert : la barre de recherche s’affiche sur le canvas', () => {
    mountGraphEditor()
    expect(screen.getByRole('search')).toBeInTheDocument()
  })
})


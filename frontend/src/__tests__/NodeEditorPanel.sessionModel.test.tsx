/**
 * Story 20.5, lot B : « Générer la suite » du panneau de nœud part du modèle de session
 * (barre d'état de la scène), plus de `DEFAULT_MODEL` en dur.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useLLMStore } from '../store/llmStore'
import { useContextStore } from '../store/contextStore'
import { documentToGraph } from '../utils/documentToGraph'
import { estimateCost } from '../api/graph'
import { getBudget } from '../api/costs'

vi.mock('../store/contextStore', () => ({
  useContextStore: vi.fn(),
}))

vi.mock('../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [] }),
}))

vi.mock('../components/shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../components/shared')>()),
  useToast: () => vi.fn(),
}))

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  estimateCost: vi.fn(),
}))

vi.mock('../api/costs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/costs')>()),
  getBudget: vi.fn(),
}))

describe('NodeEditorPanel — modèle de session', () => {
  const generateFromNode = vi.fn().mockResolvedValue({ nodeId: null })

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
    vi.mocked(estimateCost).mockResolvedValue({
      estimated_cost_eur: 0.01,
      prompt_tokens: 1000,
      completion_tokens: 200,
      model_id: 'gpt-6-luna',
      provider: 'openai',
    })
    vi.mocked(getBudget).mockResolvedValue({ amount: 0, quota: 100 } as Awaited<ReturnType<typeof getBudget>>)
    useLLMStore.setState({ model: 'gpt-6-luna' })
    const { nodes, edges } = documentToGraph(
      { schemaVersion: '1.1.0', nodes: [{ id: 'd1', speaker: 'PNJ', line: 'Bonjour' }] },
      { nodes: {} },
    )
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ nodes, edges, selectedNodeId: 'd1', undoStack: [], redoStack: [], generateFromNode })
  })

  it('« Générer la suite » porte le modèle choisi dans la barre', async () => {
    render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }))
    const button = await screen.findByRole('button', { name: /Générer la suite \(nextNode\)/ })
    await waitFor(() => expect(button).not.toBeDisabled())
    fireEvent.click(button)
    await waitFor(() => expect(generateFromNode).toHaveBeenCalledTimes(1))
    expect(generateFromNode.mock.calls[0][2].llm_model_identifier).toBe('gpt-6-luna')
  })
})

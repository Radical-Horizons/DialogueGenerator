/**
 * « Générer pour tous les choix » annonce le coût du lot (un appel par emplacement vide),
 * pas celui d'un seul nœud, et c'est ce coût-là qui l'éteint quand le budget ne suffit pas.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'
import { documentToGraph } from '../utils/documentToGraph'
import { estimateCost } from '../api/graph'
import { getBudget } from '../api/costs'
import type { EstimateCostRequest } from '../types/graph'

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

const NODE_COST_EUR = 0.1

/** Comme le serveur : un nœud, ou un par emplacement vide en lot. */
function fakeEstimate(request: EstimateCostRequest) {
  const slots = request.generate_all_choices ? 3 : 1
  return Promise.resolve({
    estimated_cost_eur: NODE_COST_EUR * slots,
    prompt_tokens: 1000 * slots,
    completion_tokens: 200 * slots,
    model_id: 'm',
    provider: 'openai',
  })
}

function loadGraph() {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'd1',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'c1', text: 'Un', targetNode: 'END' },
          { choiceId: 'c2', text: 'Deux' },
          { choiceId: 'c3', text: 'Trois' },
        ],
      },
    ],
  }
  const { nodes, edges } = documentToGraph(document, { nodes: {} })
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({ nodes, edges, selectedNodeId: 'd1', undoStack: [], redoStack: [] })
}

async function openGenerationOptions() {
  render(
    <ReactFlowProvider>
      <NodeEditorPanel />
    </ReactFlowProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Afficher' }))
  return screen.findByRole('button', { name: /Générer pour tous les choix \(3 choix → 3 nœuds\)/ })
}

describe('NodeEditorPanel — estimation du lot « tous les choix »', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
    vi.mocked(estimateCost).mockImplementation(fakeEstimate)
    vi.mocked(getBudget).mockResolvedValue({ amount: 0, quota: 100 } as Awaited<ReturnType<typeof getBudget>>)
    loadGraph()
  })

  it('demande le coût du lot et l’affiche à côté du bouton', async () => {
    await openGenerationOptions()

    const line = await screen.findByTestId('batch-estimate')
    await waitFor(() => expect(line.textContent).toMatch(/0,30\s€/))
    expect(line.textContent).toMatch(/3\s600 tokens/)
    expect(vi.mocked(estimateCost).mock.calls.some(([r]) => r.generate_all_choices === true)).toBe(true)
  })

  it('un budget qui couvre un nœud mais pas le lot n’éteint que le lot', async () => {
    vi.mocked(getBudget).mockResolvedValue({ amount: 0, quota: 0.2 } as Awaited<ReturnType<typeof getBudget>>)

    const batchButton = await openGenerationOptions()

    await waitFor(() => expect(batchButton).toBeDisabled())
    expect(screen.getByTestId('batch-estimate').textContent).toContain('Budget dépassé')
    expect(screen.getByRole('button', { name: /Générer la suite \(nextNode\)/ })).not.toBeDisabled()
  })
})

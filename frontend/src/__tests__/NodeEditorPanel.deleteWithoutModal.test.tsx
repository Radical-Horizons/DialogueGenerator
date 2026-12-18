/**
 * Story 20.18 lot C : réglage « Ancien éditeur » allumé, « Supprimer » du panneau retire la
 * réplique sans modale, en une étape d'undo, et propose « Annuler » dans un toast.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'
import { toastManager } from '../components/shared/Toast'
import { documentToGraph } from '../utils/documentToGraph'

vi.mock('../store/contextStore', () => ({
  useContextStore: vi.fn(),
}))

vi.mock('../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [] }),
}))

vi.mock('../components/shared', () => ({
  useToast: () => vi.fn(),
}))

vi.mock('../hooks/useEstimation', () => ({
  useEstimation: () => ({
    result: null, state: 'idle', error: null,
    runEstimate: vi.fn(), budgetExceeded: false, budgetWarning90: false,
  }),
}))

const hasNode = (id: string) => useGraphStore.getState().nodes.some((n) => n.id === id)

describe('NodeEditorPanel — Supprimer sans modale (20.18 lot C)', () => {
  beforeEach(() => {
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
    toastManager.clear()
    const document = {
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'd1', speaker: 'PNJ', line: 'Bonjour', choices: [{ choiceId: 'c1', text: 'Oui', targetNode: 'd2' }] },
        { id: 'd2', speaker: 'PNJ', line: 'Suite' },
      ],
    }
    const layout = { nodes: {} }
    const { nodes, edges } = documentToGraph(document, layout)
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ nodes, edges, document, layout, selectedNodeId: 'd2', selectedNodeIds: ['d2'], undoStack: [], redoStack: [] })
  })

  it('« Supprimer » retire la réplique, aucune modale ; « Annuler » du toast la rend', () => {
    render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer le nœud' }))

    expect(hasNode('d2')).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
    const toast = toastManager.getToasts().at(-1)
    expect(toast?.message).toBe('Réplique supprimée')

    act(() => toast!.actions![0].action())
    expect(hasNode('d2')).toBe(true)
  })
})

/**
 * Story 18.3 : le formulaire suit les champs texte du store tant qu'il n'a pas de saisie en attente,
 * sinon le flush (debounce ou changement de sélection) réécrit l'ancien texte par-dessus.
 * Store réel : le bug n'existe que parce que le store re-rend le panneau sans changer la sélection.
 * Depuis 18.5b et 18.7, réplique, locuteur et titre se lisent dans le store : le champ témoin est le
 * test d'une barre de test, dernier texte que le formulaire écrit encore.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'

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

const BAR_1 = 'test-node-d1-choice-0'
const BAR_2 = 'test-node-d1-choice-1'
const TESTS = ['Raison+Artisanat:8', 'Force+Athlétisme:15']

/** Les barres de test ne s'écrivent qu'à travers la réponse dont elles dérivent. */
function graphNodes(): Node[] {
  const position = { x: 0, y: 0 }
  const choices = TESTS.map((test, i) => ({ choiceId: `c${i}`, text: `Réponse ${i}`, test }))
  return [
    { id: 'd1', type: 'dialogueNode', position, data: { id: 'd1', speaker: 'Grish', line: 'Bonjour', choices } },
    ...[BAR_1, BAR_2].map((id, i) => ({
      id,
      type: 'testNode',
      position,
      data: { id, test: TESTS[i], line: `Réponse ${i}` },
    })),
  ]
}

const testOf = (nodeId: string) =>
  useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data.test

/** Écriture externe au panneau (undo, génération) sur le nœud sélectionné. */
function writeTestFromOutside(nodeId: string, test: string) {
  useGraphStore.setState((s) => ({
    nodes: s.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, test } } : n)),
  }))
}

const waitDebounce = () => act(() => new Promise((r) => setTimeout(r, 200)))

describe('NodeEditorPanel - store → form resync of text fields (story 18.3)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: graphNodes(),
      edges: [],
      selectedNodeId: BAR_1,
    })
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  })

  const renderPanel = () =>
    render(
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    )
  const dcField = () => screen.getByLabelText('DD') as HTMLInputElement

  it('reloads the form when the selected node text changes in the store, without writing it back', async () => {
    renderPanel()
    await waitDebounce()
    expect(dcField().value).toBe('8')

    act(() => writeTestFromOutside(BAR_1, 'Raison+Artisanat:12'))
    await waitDebounce()

    expect(dcField().value).toBe('12')
    expect(testOf(BAR_1)).toBe('Raison+Artisanat:12')
  })

  it('does not write the stale text back when the selection changes afterwards', async () => {
    renderPanel()
    await waitDebounce()

    act(() => writeTestFromOutside(BAR_1, 'Raison+Artisanat:12'))
    act(() => useGraphStore.getState().setSelectedNode(BAR_2))
    await waitDebounce()

    expect(testOf(BAR_1)).toBe('Raison+Artisanat:12')
    expect(dcField().value).toBe('15')
  })

  it('keeps unflushed user input when the store changes underneath', async () => {
    renderPanel()
    await waitDebounce()

    fireEvent.change(dcField(), { target: { value: '20' } })
    act(() => writeTestFromOutside(BAR_1, 'Raison+Artisanat:12'))
    expect(dcField().value).toBe('20')

    await waitDebounce()
    expect(testOf(BAR_1)).toBe('Raison+Artisanat:20')
  })
})

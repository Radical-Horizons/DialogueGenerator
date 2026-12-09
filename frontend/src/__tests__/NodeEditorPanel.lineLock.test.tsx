/**
 * Story 18.5b (A14) : la réplique s'écrit dans la scène, le panneau la montre en lecture seule.
 * Scénarios A, B et C de 18.3 : la saisie in-situ n'est jamais réécrite par un flush du panneau.
 * Remplace les tests de 18.9 qui posaient le curseur dans la réplique du panneau.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'
import { buildSavePayload } from '../store/slices/persistenceSlice'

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

function dialogueNode(id: string, line: string, choices: Record<string, unknown>[] = []): Node {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, title: '', speaker: 'PNJ', line, choices, nextNode: '' },
  }
}

const dataOf = (nodeId: string) => useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data
/** Ce qu'écrit le champ in-situ (`DialogueLineField.commitLine`) : les données du nœud, réplique remplacée. */
const writeInSitu = (nodeId: string, line: string) =>
  act(() => useGraphStore.getState().updateNode(nodeId, { data: { ...dataOf(nodeId), line } }))
const waitDebounce = () => act(() => new Promise((r) => setTimeout(r, 200)))
const lineView = () => screen.getByTestId('node-editor-line')

function renderPanel() {
  return render(
    <MemoryRouter>
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    </MemoryRouter>
  )
}

describe('NodeEditorPanel — verrou de la réplique (story 18.5b, A14)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: 'grish_porte.json',
      nodes: [
        dialogueNode('n1', 'Bonjour', [{ text: 'Partir', choiceId: 'c0', targetNode: 'n2' }]),
        dialogueNode('n2', 'Au revoir'),
      ],
      edges: [],
      selectedNodeId: 'n1',
      undoStack: [],
      redoStack: [],
    })
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  })

  it('réplique en lecture seule, lien « Écrire dans la scène » vers la vue Script', () => {
    renderPanel()
    expect(lineView()).toHaveAttribute('aria-readonly', 'true')
    expect(lineView()).toHaveTextContent('Bonjour')
    expect(lineView()).not.toHaveAttribute('data-store-undo')
    expect(screen.getByRole('textbox', { name: 'Dialogue' })).toBe(lineView())
    expect(screen.getByTestId('node-editor-write-in-scene')).toHaveAttribute(
      'href',
      '/scene?scene=grish_porte&vue=script',
    )
  })

  it('l’ouverture ne prend pas le focus et ne pose aucun curseur', () => {
    renderPanel()
    expect(document.activeElement).not.toBe(lineView())
  })

  it('scénario A : panneau ouvert en édition sur n1, saisie dans la carte n1 — le panneau suit, aucun flush ne la réécrit', async () => {
    renderPanel()
    await waitDebounce()
    // Saisie en attente dans le panneau (locuteur) : son flush partira après la saisie in-situ.
    fireEvent.change(screen.getByPlaceholderText('Nom du personnage'), { target: { value: 'Grish' } })
    writeInSitu('n1', 'Bonjour, voyageur.')
    expect(lineView()).toHaveTextContent('Bonjour, voyageur.')

    await waitDebounce()
    expect(dataOf('n1')).toMatchObject({ speaker: 'Grish', line: 'Bonjour, voyageur.' })
    expect(lineView()).toHaveTextContent('Bonjour, voyageur.')
  })

  it('scénario B : saisie dans n1 puis clic sur n2 — n1 garde la saisie, choix et lien intacts', async () => {
    renderPanel()
    await waitDebounce()
    fireEvent.change(screen.getByPlaceholderText('Nom du personnage'), { target: { value: 'Grish' } })
    writeInSitu('n1', 'Saisie in-situ')
    act(() => useGraphStore.getState().setSelectedNode('n2'))
    await waitDebounce()

    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
    expect(dataOf('n1')?.speaker).toBe('Grish')
    expect((dataOf('n1')?.choices as { targetNode?: string }[])[0].targetNode).toBe('n2')
    expect(lineView()).toHaveTextContent('Au revoir')
  })

  it('scénario C : saisie dans n1 puis sauvegarde — le document enregistré porte la saisie', async () => {
    const { unmount } = renderPanel()
    await waitDebounce()
    fireEvent.change(screen.getByPlaceholderText('Nom du personnage'), { target: { value: 'Grish' } })
    writeInSitu('n1', 'Saisie in-situ')
    // Démontage = flush synchrone du panneau, comme avant un enregistrement ou un changement de vue.
    unmount()

    const payload = buildSavePayload(useGraphStore.getState())
    const saved = (payload.document as { nodes: { id: string; line?: string; speaker?: string }[] }).nodes.find(
      (n) => n.id === 'n1',
    )
    expect(saved).toMatchObject({ line: 'Saisie in-situ', speaker: 'Grish' })
  })

  it('réplique affichée avec ses didascalies, sans les astérisques', () => {
    act(() => useGraphStore.getState().updateNode('n1', { data: { ...dataOf('n1'), line: '*Il sourit.* Bonjour' } }))
    renderPanel()
    expect(lineView()).toHaveTextContent('Il sourit.')
    expect(lineView().textContent).not.toContain('*')
  })

  it('suppression d’une réponse dans la scène puis flush du panneau : la réplique écrite dans la carte est gardée', async () => {
    act(() =>
      useGraphStore.setState({
        nodes: [
          dialogueNode('n1', 'Bonjour', [
            { text: 'Partir', choiceId: 'c0', targetNode: 'n2' },
            { text: 'Rester', choiceId: 'c1' },
          ]),
          dialogueNode('n2', 'Au revoir'),
        ],
      }),
    )
    renderPanel()
    await waitDebounce()
    writeInSitu('n1', 'Saisie in-situ')
    // Depuis 18.6 lot B, une réponse se supprime dans la scène ; le flush du panneau suit.
    act(() => {
      useGraphStore.getState().removeChoice('n1', 'c1')
    })
    fireEvent.change(screen.getByPlaceholderText('Nom du personnage'), { target: { value: 'Grish' } })
    await waitDebounce()

    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
    expect((dataOf('n1')?.choices as { text: string }[]).map((c) => c.text)).toEqual(['Partir'])
  })

  it('pré-flush de CTRL+Z : le panneau pousse sa saisie sans toucher à la réplique', async () => {
    renderPanel()
    await waitDebounce()
    fireEvent.change(screen.getByPlaceholderText('Nom du personnage'), { target: { value: 'Grish' } })
    writeInSitu('n1', 'Saisie in-situ')
    fireEvent.keyDown(screen.getByPlaceholderText('Nom du personnage'), { key: 'z', ctrlKey: true })
    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
  })
})

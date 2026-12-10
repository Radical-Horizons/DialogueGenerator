/**
 * Stories 18.5b et 18.7 (A14) : réplique, locuteur et titre s'écrivent dans la scène, le panneau les
 * montre en lecture seule. Scénarios A, B et C de 18.3 : la saisie in-situ n'est jamais réécrite par
 * un flush du panneau. Le champ témoin du panneau est l'influence d'une réponse.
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
import { commitNodeText, type NodeTextField } from '../components/scene/nodeTextField'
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
/** Ce qu'écrivent les champs in-situ (réplique, locuteur, titre). */
const writeInSitu = (nodeId: string, text: string, field: NodeTextField = 'line') =>
  act(() => commitNodeText(nodeId, field, text))
const influenceField = () =>
  document.querySelector('input[name="choices.0.influenceDelta"]') as HTMLInputElement
/** Saisie en attente dans le panneau : son flush partira après la saisie in-situ. */
const typeInPanel = () => fireEvent.change(influenceField(), { target: { value: '2' } })
const influenceOf = (nodeId: string) =>
  (dataOf(nodeId)?.choices as { influenceDelta?: number }[])[0].influenceDelta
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
    typeInPanel()
    writeInSitu('n1', 'Bonjour, voyageur.')
    expect(lineView()).toHaveTextContent('Bonjour, voyageur.')

    await waitDebounce()
    expect(influenceOf('n1')).toBe(2)
    expect(dataOf('n1')?.line).toBe('Bonjour, voyageur.')
    expect(lineView()).toHaveTextContent('Bonjour, voyageur.')
  })

  it('scénario B : saisie dans n1 puis clic sur n2 — n1 garde la saisie, choix et lien intacts', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Saisie in-situ')
    act(() => useGraphStore.getState().setSelectedNode('n2'))
    await waitDebounce()

    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
    expect(influenceOf('n1')).toBe(2)
    expect((dataOf('n1')?.choices as { targetNode?: string }[])[0].targetNode).toBe('n2')
    expect(lineView()).toHaveTextContent('Au revoir')
  })

  it('scénario C : saisie dans n1 puis sauvegarde — le document enregistré porte la saisie', async () => {
    const { unmount } = renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Saisie in-situ')
    // Démontage = flush synchrone du panneau, comme avant un enregistrement ou un changement de vue.
    unmount()

    const payload = buildSavePayload(useGraphStore.getState())
    const saved = (payload.document as { nodes: { id: string; line?: string; choices?: unknown[] }[] }).nodes.find(
      (n) => n.id === 'n1',
    )
    expect(saved).toMatchObject({ line: 'Saisie in-situ', choices: [{ influenceDelta: 2 }] })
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
    typeInPanel()
    await waitDebounce()

    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
    expect((dataOf('n1')?.choices as { text: string }[]).map((c) => c.text)).toEqual(['Partir'])
  })

  it('CTRL+Z dans un champ du panneau reste natif et ne touche pas à la réplique', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Saisie in-situ')
    expect(fireEvent.keyDown(influenceField(), { key: 'z', ctrlKey: true })).toBe(true)
    await waitDebounce()
    expect(dataOf('n1')?.line).toBe('Saisie in-situ')
    expect(influenceOf('n1')).toBe(2)
  })
})

describe.each([
  { field: 'speaker' as const, name: 'Speaker', testId: 'node-editor-speaker', link: 'node-editor-write-speaker-in-scene', before: 'PNJ', empty: 'Locuteur à préciser' },
  { field: 'title' as const, name: 'Titre', testId: 'node-editor-title', link: 'node-editor-write-title-in-scene', before: 'Accueil', empty: 'Sans titre' },
])('NodeEditorPanel — verrou de `$field` (story 18.7, A14)', ({ field, name, testId, link, before, empty }) => {
  const view = () => screen.getByTestId(testId)

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    const n1 = dialogueNode('n1', 'Bonjour', [{ text: 'Partir', choiceId: 'c0', targetNode: 'n2' }])
    n1.data = { ...n1.data, title: 'Accueil', stableID: 'stable-1' }
    useGraphStore.setState({
      documentId: 'grish_porte.json',
      nodes: [n1, dialogueNode('n2', 'Au revoir')],
      edges: [],
      selectedNodeId: 'n1',
      undoStack: [],
      redoStack: [],
    })
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  })

  it('lecture seule, hors du formulaire, avec « Écrire dans la scène »', () => {
    renderPanel()
    expect(screen.getByRole('textbox', { name })).toBe(view())
    expect(view()).toHaveAttribute('aria-readonly', 'true')
    expect(view()).toHaveTextContent(before)
    expect(document.querySelector(`[name="${field}"]`)).toBeNull()
    expect(screen.getByTestId(link)).toHaveAttribute('href', '/scene?scene=grish_porte&vue=script')
    writeInSitu('n1', '', field)
    expect(view()).toHaveTextContent(empty)
  })

  it('scénario A : le panneau suit la saisie de la carte, son flush ne la réécrit pas', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Écrit en scène', field)
    expect(view()).toHaveTextContent('Écrit en scène')
    await waitDebounce()
    expect(influenceOf('n1')).toBe(2)
    expect(dataOf('n1')).toMatchObject({ [field]: 'Écrit en scène', stableID: 'stable-1' })
  })

  it('scénario B : saisie dans n1 puis clic sur n2 — n1 garde la saisie et ses liens', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Écrit en scène', field)
    act(() => useGraphStore.getState().setSelectedNode('n2'))
    await waitDebounce()
    expect(influenceOf('n1')).toBe(2)
    expect(dataOf('n1')).toMatchObject({ [field]: 'Écrit en scène', choices: [{ targetNode: 'n2' }] })
    expect(dataOf('n2')?.[field]).toBe(field === 'speaker' ? 'PNJ' : '')
  })

  it('scénario C : saisie dans n1 puis sauvegarde — le document enregistré porte la saisie', async () => {
    const { unmount } = renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'Écrit en scène', field)
    unmount()
    const { nodes } = buildSavePayload(useGraphStore.getState()).document as { nodes: { id: string }[] }
    expect(nodes.find((n) => n.id === 'n1')).toMatchObject({
      [field]: 'Écrit en scène',
      choices: [{ influenceDelta: 2 }],
    })
  })
})

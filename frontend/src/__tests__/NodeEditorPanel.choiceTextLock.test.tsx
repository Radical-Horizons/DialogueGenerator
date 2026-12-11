/**
 * Story 18.6 (A14) : le texte des réponses s'écrit dans la scène, le panneau le montre en lecture.
 * Scénarios A, B et C de 18.3 appliqués à une réponse : la saisie in-situ n'est jamais réécrite
 * par un flush du panneau, et `targetNode` reste posé.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useContextStore } from '../store/contextStore'
import { buildSavePayload } from '../store/slices/persistenceSlice'
import { useGraphViewStore } from '../store/graphViewStore'
import { buildChoiceEdge } from '../utils/graphEdgeBuilders'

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

type StoreChoice = { text?: string; choiceId?: string; targetNode?: string; influenceDelta?: number }

const dataOf = (nodeId: string) => useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data
const choicesOf = (nodeId: string) => (dataOf(nodeId)?.choices ?? []) as StoreChoice[]
/** Ce qu'écrit le champ in-situ (`DialogueChoiceField`). */
const writeInSitu = (nodeId: string, choiceKey: string, text: string) =>
  act(() => useGraphStore.getState().updateChoiceText(nodeId, choiceKey, text))
const waitDebounce = () => act(() => new Promise((r) => setTimeout(r, 200)))
/** Champ témoin du panneau depuis 18.7 (locuteur en lecture seule) : l'influence d'une réponse. */
const influenceField = () =>
  document.querySelector('input[name="choices.0.influenceDelta"]') as HTMLInputElement
const typeInPanel = () => fireEvent.change(influenceField(), { target: { value: '2' } })
const influenceOf = (nodeId: string) => choicesOf(nodeId)[0].influenceDelta
const choiceView = (index: number) => screen.getByTestId(`choice-text-${index}`)

function renderPanel() {
  return render(
    <MemoryRouter>
      <ReactFlowProvider>
        <NodeEditorPanel />
      </ReactFlowProvider>
    </MemoryRouter>
  )
}

describe('NodeEditorPanel — verrou du texte des réponses (story 18.6, A14)', () => {
  beforeEach(() => {
    useGraphViewStore.getState().resetFlush()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      documentId: 'grish_porte.json',
      nodes: [
        dialogueNode('n1', 'Bonjour', [
          { text: 'Partir', choiceId: 'c0', targetNode: 'n2' },
          { text: 'Rester', choiceId: 'c1', targetNode: 'n3' },
        ]),
        dialogueNode('n2', 'Au revoir'),
        dialogueNode('n3', 'Bienvenue'),
      ],
      edges: [],
      selectedNodeId: 'n1',
      undoStack: [],
      redoStack: [],
    })
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  })

  it('monté, il écoute le flush ; démonté, plus personne (20.9 lot C)', () => {
    const before = useGraphViewStore.getState().flushListeners
    const { unmount } = renderPanel()
    expect(useGraphViewStore.getState().flushListeners).toBe(before + 1)
    unmount()
    expect(useGraphViewStore.getState().flushListeners).toBe(before)
  })

  it('texte en lecture seule, sans champ du formulaire, lien « Écrire dans la scène »', () => {
    renderPanel()
    expect(choiceView(0)).toHaveAttribute('aria-readonly', 'true')
    expect(choiceView(0)).toHaveTextContent('Partir')
    expect(choiceView(0)).not.toHaveAttribute('data-store-undo')
    expect(screen.getAllByRole('textbox', { name: 'Texte du choix' })).toHaveLength(2)
    expect(document.querySelector('textarea[name^="choices."]')).toBeNull()
    expect(screen.getByTestId('choice-write-in-scene-1')).toHaveAttribute(
      'href',
      '/scene?scene=grish_porte&vue=script',
    )
  })

  it('réponse vide : « Réponse vide », didascalies sans astérisques', () => {
    writeInSitu('n1', 'c0', '')
    writeInSitu('n1', 'c1', '*Il hésite.* Rester')
    renderPanel()
    expect(choiceView(0)).toHaveTextContent('Réponse vide')
    expect(choiceView(1)).toHaveTextContent('Il hésite.')
    expect(choiceView(1).textContent).not.toContain('*')
  })

  it('scénario A : panneau ouvert sur n1, frappe dans une réponse de la carte n1 — le panneau suit, aucun flush ne la réécrit', async () => {
    renderPanel()
    await waitDebounce()
    // Saisie en attente dans le panneau : son flush partira après la saisie in-situ.
    typeInPanel()
    writeInSitu('n1', 'c1', 'Rester un peu')
    expect(choiceView(1)).toHaveTextContent('Rester un peu')

    await waitDebounce()
    expect(influenceOf('n1')).toBe(2)
    expect(choicesOf('n1')).toEqual([
      expect.objectContaining({ choiceId: 'c0', text: 'Partir', targetNode: 'n2' }),
      expect.objectContaining({ choiceId: 'c1', text: 'Rester un peu', targetNode: 'n3' }),
    ])
    expect(choiceView(1)).toHaveTextContent('Rester un peu')
  })

  it('scénario B : frappe dans n1 puis clic sur n2 — n1 garde la saisie, liens intacts', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'c0', 'Partir vite')
    act(() => useGraphStore.getState().setSelectedNode('n2'))
    await waitDebounce()

    expect(influenceOf('n1')).toBe(2)
    expect(choicesOf('n1').map((c) => [c.choiceId, c.text, c.targetNode])).toEqual([
      ['c0', 'Partir vite', 'n2'],
      ['c1', 'Rester', 'n3'],
    ])
  })

  it('scénario C : frappe dans n1 puis sauvegarde — le document enregistré porte la saisie et les cibles', async () => {
    // Réponses reliées comme après `connectNodes` : la sauvegarde relit les cibles sur les arêtes.
    useGraphStore.setState({
      edges: [
        buildChoiceEdge({ sourceId: 'n1', targetId: 'n2', choiceIndex: 0, choiceText: 'Partir', choiceId: 'c0' }),
        buildChoiceEdge({ sourceId: 'n1', targetId: 'n3', choiceIndex: 1, choiceText: 'Rester', choiceId: 'c1' }),
      ],
    })
    const { unmount } = renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'c1', 'Rester dormir')
    // Démontage = flush synchrone du panneau, comme avant un enregistrement ou un changement de vue.
    unmount()

    const payload = buildSavePayload(useGraphStore.getState())
    const saved = (payload.document as { nodes: { id: string; choices?: StoreChoice[] }[] }).nodes.find(
      (n) => n.id === 'n1',
    )
    expect(saved?.choices?.map((c) => [c.choiceId, c.text, c.targetNode])).toEqual([
      ['c0', 'Partir', 'n2'],
      ['c1', 'Rester dormir', 'n3'],
    ])
  })

  it('flush demandé (requestFlush → handleSubmit) avec une réponse vide : la saisie du panneau passe, la réponse reste vide', async () => {
    // Réponses sinon valides au schéma (deltas, conditions) : seul le texte vide est en jeu.
    const valid = {
      influenceDelta: 0,
      respectDelta: 0,
      visibilityConditions: { combinator: 'AND', items: [{ kind: 'flag_bool', flagId: 'porte_ouverte', equals: true }] },
    }
    useGraphStore.setState({
      nodes: [
        dialogueNode('n1', 'Bonjour', [
          { text: '', choiceId: 'c0', targetNode: 'n2', ...valid },
          { text: 'Rester', choiceId: 'c1', targetNode: 'n3', ...valid },
        ]),
        dialogueNode('n2', 'Au revoir'),
        dialogueNode('n3', 'Bienvenue'),
      ],
    })
    // Vidée dans la scène avant l'ouverture du panneau : le formulaire porte lui aussi ''.
    renderPanel()
    await waitDebounce()
    typeInPanel()
    act(() => useGraphViewStore.getState().requestFlush())

    await waitFor(() => expect(useGraphViewStore.getState().flushRequested).toBe(false))
    expect(influenceOf('n1')).toBe(2)
    expect(choicesOf('n1')[0].text).toBe('')
    expect(choicesOf('n1')[0].targetNode).toBe('n2')
  })

  it('CTRL+Z dans un champ du panneau reste natif et ne touche pas au texte des réponses', async () => {
    renderPanel()
    await waitDebounce()
    typeInPanel()
    writeInSitu('n1', 'c0', 'Partir vite')
    expect(fireEvent.keyDown(influenceField(), { key: 'z', ctrlKey: true })).toBe(true)
    await waitDebounce()
    expect(choicesOf('n1')[0]).toMatchObject({ text: 'Partir vite', influenceDelta: 2 })
  })

  it('lot B : aucun bouton du panneau n’ajoute ni ne supprime une réponse', async () => {
    renderPanel()
    await waitDebounce()
    expect(screen.queryByRole('button', { name: /ajouter un choix/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /supprimer (le|ce) choix/i })).not.toBeInTheDocument()
    expect(screen.getByTestId('node-editor-choices-in-scene')).toHaveTextContent(/écrire dans la scène/i)
  })

  it('lot B : réponse supprimée dans la scène, le flush du panneau ne la recrée pas', async () => {
    renderPanel()
    await waitDebounce()
    writeInSitu('n1', 'c1', 'Rester écrit dans la carte')
    act(() => {
      useGraphStore.getState().removeChoice('n1', 'c0')
    })
    typeInPanel()
    await waitDebounce()

    expect(influenceOf('n1')).toBe(2)
    expect(choicesOf('n1').map((c) => [c.choiceId, c.text, c.targetNode])).toEqual([
      ['c1', 'Rester écrit dans la carte', 'n3'],
    ])
    expect(screen.getAllByTestId(/^choice-text-/)).toHaveLength(1)
  })

  it('lot B : réponse ajoutée dans la scène, le panneau la montre et son flush la garde', async () => {
    renderPanel()
    await waitDebounce()
    let key: string | null = null
    act(() => {
      key = useGraphStore.getState().addChoice('n1')
    })
    expect(key).toBe('choice_n1_0')
    await waitFor(() => expect(screen.getAllByTestId(/^choice-text-/)).toHaveLength(3))
    typeInPanel()
    await waitDebounce()
    expect(choicesOf('n1').map((c) => [c.choiceId, c.targetNode])).toEqual([
      ['c0', 'n2'],
      ['c1', 'n3'],
      ['choice_n1_0', 'END'],
    ])
  })
})

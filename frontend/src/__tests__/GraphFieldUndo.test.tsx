/**
 * Story 18.4 : CTRL+Z / CTRL+Y dans un champ du graphe passent par l'undo du store, jamais par
 * l'undo natif du DOM ; l'opération est annoncée dans la région `status`.
 * Store réel ; les raccourcis sont enregistrés comme dans `useGraphToolbar`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { GraphHistoryAnnouncer } from '../components/graph/GraphHistoryAnnouncer'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { useContextStore } from '../store/contextStore'
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts'
import { graphUndoRedoShortcuts } from '../hooks/useGraphToolbar'

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return { ...mod, Handle: () => null }
})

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

/** Les raccourcis réels de `useGraphToolbar`. */
function UndoShortcuts({ children, loading = false }: { children: ReactNode; loading?: boolean }) {
  useKeyboardShortcuts(graphUndoRedoShortcuts(loading))
  return (
    <ReactFlowProvider>
      {children}
      <GraphHistoryAnnouncer />
    </ReactFlowProvider>
  )
}

function dialogueNode(id: string, line: string): Node {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, title: '', speaker: 'PNJ', line, choices: [{ text: 'Oui' }], nextNode: '' },
  }
}

const lineOf = (nodeId: string) =>
  useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data.line
const announcement = () => screen.getByRole('status').textContent
/** `fireEvent` rend `false` quand l'action par défaut (l'undo natif) a été empêchée. */
const ctrl = (el: HTMLElement, key: string, shiftKey = false) =>
  fireEvent.keyDown(el, { key, ctrlKey: true, shiftKey })
const waitDebounce = () => act(() => new Promise((r) => setTimeout(r, 200)))

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes: [dialogueNode('START', 'Bonjour')],
    edges: [],
    selectedNodeId: 'START',
    undoStack: [],
    redoStack: [],
    historyAnnouncement: null,
  })
  vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
})

describe('carte en écriture', () => {
  beforeEach(() => {
    useGraphViewStore.setState({ zoomTier: 'write', writingNodeId: 'START' })
    useUiLayoutStore.setState({ inspectorTab: null, textCardsTestBars: false })
  })

  const renderCard = () => {
    const props = { id: 'START', data: dialogueNode('START', 'Bonjour').data, selected: true }
    return render(
      <UndoShortcuts>
        <TextCardNode {...(props as unknown as ComponentProps<typeof TextCardNode>)} />
      </UndoShortcuts>,
    )
  }
  const field = () => screen.getByTestId('text-card-editor') as HTMLTextAreaElement

  it('CTRL+Z restaure store et champ, annonce le texte ; CTRL+Y et CTRL+MAJ+Z le rétablissent', () => {
    renderCard()
    fireEvent.change(field(), { target: { value: 'Bonjour toi' } })
    expect(lineOf('START')).toBe('Bonjour toi')

    expect(ctrl(field(), 'z')).toBe(false)
    expect(lineOf('START')).toBe('Bonjour')
    expect(field().value).toBe('Bonjour')
    expect(announcement()).toBe('Annulé : réplique de PNJ — « Bonjour »')

    expect(ctrl(field(), 'y')).toBe(false)
    expect(field().value).toBe('Bonjour toi')
    expect(announcement()).toBe('Rétabli : réplique de PNJ — « Bonjour toi »')

    act(() => useGraphStore.getState().undo())
    expect(ctrl(field(), 'Z', true)).toBe(false)
    expect(field().value).toBe('Bonjour toi')
  })

  it('après CTRL+Z, curseur en fin de zone restaurée et frappe suivante depuis le texte restauré', () => {
    renderCard()
    fireEvent.change(field(), { target: { value: 'Bon toi jour' } })
    expect(document.activeElement).toBe(field())

    ctrl(field(), 'z')
    expect(field().value).toBe('Bonjour')
    expect(field().selectionStart).toBe(3)

    fireEvent.change(field(), { target: { value: `${field().value} !` } })
    expect(lineOf('START')).toBe('Bonjour !')
  })

  it('chargement en cours : CTRL+Z ne fait rien', () => {
    const props = { id: 'START', data: dialogueNode('START', 'Bonjour').data, selected: true }
    render(
      <UndoShortcuts loading>
        <TextCardNode {...(props as unknown as ComponentProps<typeof TextCardNode>)} />
      </UndoShortcuts>,
    )
    fireEvent.change(field(), { target: { value: 'Bonjour toi' } })

    expect(ctrl(field(), 'z')).toBe(false)
    expect(lineOf('START')).toBe('Bonjour toi')
    expect(field().value).toBe('Bonjour toi')
  })

  it('pile vide : rien ne change, et l\'undo natif reste bloqué', () => {
    renderCard()
    expect(ctrl(field(), 'z')).toBe(false)
    expect(lineOf('START')).toBe('Bonjour')
    expect(field().value).toBe('Bonjour')
    expect(screen.getByRole('status').textContent).toBe('')
  })
})

describe('panneau du nœud', () => {
  const renderPanel = () =>
    render(
      <UndoShortcuts>
        <NodeEditorPanel />
      </UndoShortcuts>,
    )
  const lineField = () => screen.getByPlaceholderText('Texte du dialogue...') as HTMLTextAreaElement

  it('pousse la saisie en attente puis l\'annule avec sa rafale ; la frappe suivante part du texte restauré', async () => {
    renderPanel()
    await waitDebounce()

    fireEvent.change(lineField(), { target: { value: 'Bonjour toi' } })
    await waitDebounce()
    // Saisie encore dans le debounce au moment du CTRL+Z.
    fireEvent.change(lineField(), { target: { value: 'Bonjour toi et moi' } })
    expect(lineOf('START')).toBe('Bonjour toi')

    expect(ctrl(lineField(), 'z')).toBe(false)
    expect(lineOf('START')).toBe('Bonjour')
    await waitDebounce()
    expect(lineField().value).toBe('Bonjour')
    expect(lineOf('START')).toBe('Bonjour')
    expect(announcement()).toBe('Annulé : réplique de PNJ — « Bonjour »')

    expect(ctrl(lineField(), 'y')).toBe(false)
    await waitDebounce()
    expect(lineField().value).toBe('Bonjour toi et moi')
    expect(announcement()).toBe('Rétabli : réplique de PNJ — « Bonjour toi et moi »')

    act(() => useGraphStore.getState().undo())
    await waitDebounce()
    fireEvent.change(lineField(), { target: { value: `${lineField().value} !` } })
    await waitDebounce()
    expect(lineOf('START')).toBe('Bonjour !')
  })

  it('le champ qui a le focus garde son curseur en fin de zone restaurée', async () => {
    renderPanel()
    await waitDebounce()
    lineField().focus()
    fireEvent.change(lineField(), { target: { value: 'Bon toi jour' } })

    ctrl(lineField(), 'z')
    await waitDebounce()

    expect(lineField().value).toBe('Bonjour')
    expect(document.activeElement).toBe(lineField())
    expect(lineField().selectionStart).toBe(3)
  })

  it.each([
    ['title', 'Libellé du nœud (affichage)', 'Ouverture', 'Annulé : titre — vidé'],
    ['speaker', 'Nom du personnage', 'Grish', 'Annulé : locuteur — « PNJ »'],
  ])('%s : CTRL+Z annule le store, pas le DOM seul', async (key, placeholder, typed, message) => {
    renderPanel()
    await waitDebounce()
    const input = () => screen.getByPlaceholderText(placeholder) as HTMLInputElement
    const before = input().value

    fireEvent.change(input(), { target: { value: typed } })
    expect(ctrl(input(), 'z')).toBe(false)
    await waitDebounce()

    expect(input().value).toBe(before)
    expect(useGraphStore.getState().nodes[0].data[key] ?? '').toBe(before)
    expect(announcement()).toBe(message)
  })

  it('le texte d\'une réponse suit le même chemin', async () => {
    renderPanel()
    await waitDebounce()
    const choice = screen.getByPlaceholderText('Texte du choix...') as HTMLTextAreaElement

    fireEvent.change(choice, { target: { value: 'Oui, bien sûr' } })
    expect(ctrl(choice, 'z')).toBe(false)
    await waitDebounce()

    // Le reset regénère les lignes du tableau de choix : relire le champ.
    expect((screen.getByPlaceholderText('Texte du choix...') as HTMLTextAreaElement).value).toBe('Oui')
    expect(announcement()).toBe('Annulé : réponse 1 — « Oui »')
  })

  it('« Instructions » garde l\'undo natif et ne touche pas au store', async () => {
    renderPanel()
    await waitDebounce()
    fireEvent.change(lineField(), { target: { value: 'Bonjour toi' } })
    await waitDebounce()
    expect(useGraphStore.getState().undoStack).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }))
    const instructions = screen.getByPlaceholderText('Décrivez ce que vous voulez générer...')
    expect(ctrl(instructions, 'z')).toBe(true)

    expect(lineOf('START')).toBe('Bonjour toi')
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
  })
})

describe('undo structurel', () => {
  it('annonce « Annulé » sans texte', () => {
    render(<UndoShortcuts>{null}</UndoShortcuts>)
    act(() => {
      useGraphStore.getState()._pushUndoSnapshot()
      useGraphStore.setState((s) => ({ nodes: [...s.nodes, dialogueNode('N2', 'Nouveau')] }))
      useGraphStore.getState().undo()
    })
    expect(announcement()).toBe('Annulé')
  })
})

/**
 * Story 18.4 : CTRL+Z / CTRL+Y dans un champ du graphe passent par l'undo du store, jamais par
 * l'undo natif du DOM ; l'opération est annoncée dans la région `status`.
 * Store réel ; les raccourcis sont enregistrés comme dans `useGraphToolbar`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { GraphHistoryAnnouncer } from '../components/graph/GraphHistoryAnnouncer'
import { useGraphStore } from '../store/graphStore'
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

describe('panneau du nœud', () => {
  const renderPanel = () =>
    render(
      <UndoShortcuts>
        <NodeEditorPanel />
      </UndoShortcuts>,
    )
  // Story 18.5b : la réplique du panneau est en lecture seule ; le champ témoin est le locuteur.
  const speakerField = () => screen.getByPlaceholderText('Nom du personnage') as HTMLInputElement
  const speakerOf = (nodeId: string) =>
    useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.data.speaker

  it('pousse la saisie en attente puis l’annule avec sa rafale ; la frappe suivante part du texte restauré', async () => {
    renderPanel()
    await waitDebounce()

    fireEvent.change(speakerField(), { target: { value: 'PNJ toi' } })
    await waitDebounce()
    // Saisie encore dans le debounce au moment du CTRL+Z.
    fireEvent.change(speakerField(), { target: { value: 'PNJ toi et moi' } })
    expect(speakerOf('START')).toBe('PNJ toi')

    expect(ctrl(speakerField(), 'z')).toBe(false)
    expect(speakerOf('START')).toBe('PNJ')
    await waitDebounce()
    expect(speakerField().value).toBe('PNJ')
    expect(speakerOf('START')).toBe('PNJ')
    expect(announcement()).toBe('Annulé : locuteur — « PNJ »')

    expect(ctrl(speakerField(), 'y')).toBe(false)
    await waitDebounce()
    expect(speakerField().value).toBe('PNJ toi et moi')
    expect(announcement()).toBe('Rétabli : locuteur — « PNJ toi et moi »')

    act(() => useGraphStore.getState().undo())
    await waitDebounce()
    fireEvent.change(speakerField(), { target: { value: `${speakerField().value} !` } })
    await waitDebounce()
    expect(speakerOf('START')).toBe('PNJ !')
  })

  it('le champ qui a le focus garde son curseur en fin de zone restaurée', async () => {
    renderPanel()
    await waitDebounce()
    speakerField().focus()
    fireEvent.change(speakerField(), { target: { value: 'P toi NJ' } })

    ctrl(speakerField(), 'z')
    await waitDebounce()

    expect(speakerField().value).toBe('PNJ')
    expect(document.activeElement).toBe(speakerField())
    expect(speakerField().selectionStart).toBe(1)
  })

  it('la réplique, en lecture seule, garde la valeur du store après un CTRL+Z', async () => {
    renderPanel()
    await waitDebounce()
    // Comme `DialogueLineField` : toutes les données du nœud, réplique remplacée.
    const { data } = useGraphStore.getState().nodes[0]
    act(() => useGraphStore.getState().updateNode('START', { data: { ...data, line: 'Bonjour toi' } }))
    expect(ctrl(speakerField(), 'z')).toBe(false)
    await waitDebounce()
    expect(lineOf('START')).toBe('Bonjour')
    expect(screen.getByTestId('node-editor-line')).toHaveTextContent(/^Bonjour$/)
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

  // Story 18.6 : le texte d'une réponse s'écrit dans la scène ; le panneau le lit dans le store.
  it('le texte d\'une réponse, en lecture seule, garde la valeur du store après un CTRL+Z', async () => {
    renderPanel()
    await waitDebounce()
    act(() => useGraphStore.getState().updateChoiceText('START', '__idx_0', 'Oui, bien sûr'))
    expect(screen.getByTestId('choice-text-0')).toHaveTextContent(/^Oui, bien sûr$/)

    expect(ctrl(speakerField(), 'z')).toBe(false)
    await waitDebounce()

    const choices = useGraphStore.getState().nodes[0].data.choices as Array<{ text: string }>
    expect(choices[0].text).toBe('Oui')
    expect(screen.getByTestId('choice-text-0')).toHaveTextContent(/^Oui$/)
    expect(screen.getByTestId('choice-text-0')).not.toHaveAttribute('data-store-undo')
    expect(announcement()).toBe('Annulé : réponse 1 — « Oui »')
  })

  it('« Instructions » garde l\'undo natif et ne touche pas au store', async () => {
    renderPanel()
    await waitDebounce()
    fireEvent.change(speakerField(), { target: { value: 'Grish' } })
    await waitDebounce()
    expect(useGraphStore.getState().undoStack).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Afficher' }))
    const instructions = screen.getByPlaceholderText('Décrivez ce que vous voulez générer...')
    expect(ctrl(instructions, 'z')).toBe(true)

    expect(speakerOf('START')).toBe('Grish')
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

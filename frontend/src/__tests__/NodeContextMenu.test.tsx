/**
 * Story 2.12 (FR33): Actions contextuelles sur nœuds — menu clic droit.
 * Task 1.1 + Task 4.1 : Tests unitaires NodeContextMenu.
 * AC #1 : bouton "Éditer" présent en première position avant "Générer".
 * AC #2 : clic "Éditer" appelle setSelectedNode(id), requestNodeEdit(id) et onClose().
 * AC #4.4 : non-régression — options existantes toujours présentes.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import React from 'react'
import { render, screen, fireEvent } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { NodeContextMenu } from '../components/graph/NodeContextMenu'
import { useGraphViewStore } from '../store/graphViewStore'
import { useGraphStore } from '../store/graphStore'
import { useAuthStore } from '../store/authStore'
import { useDiscussionStore } from '../store/discussionStore'

const mockSetSelectedNode = vi.fn()
const mockDuplicateNode = vi.fn()
const mockRemoveNodes = vi.fn()
const TESTED_NODES = [
  {
    id: 'START',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { choices: [{ text: 'Saluer' }, { text: 'Forcer', test: 'Force:12' }] },
  },
]

vi.mock('../hooks/useNodeRemovalToast', () => ({
  removeNodesWithUndoToast: (ids: string[]) => mockRemoveNodes(ids),
}))

const mockGetNode = vi.fn()

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    useReactFlow: () => ({
      getNode: mockGetNode,
    }),
  }
})

const realGraph = useGraphStore.getState()

beforeEach(() => {
  useGraphStore.setState({ setSelectedNode: mockSetSelectedNode, duplicateNode: mockDuplicateNode, nodes: TESTED_NODES, documentId: 'forge' })
  useAuthStore.setState({ isAuthenticated: true, user: { id: 1, username: 'marc', role: 'admin' } as never })
  useDiscussionStore.getState().reset('forge')
})

afterEach(() => {
  useGraphStore.setState({ setSelectedNode: realGraph.setSelectedNode, duplicateNode: realGraph.duplicateNode, nodes: [], documentId: null })
  useAuthStore.setState({ isAuthenticated: false, user: null })
})

function renderMenu(id = 'node-abc', onClose = vi.fn()) {
  return render(
    React.createElement(
      ReactFlowProvider,
      null,
      React.createElement(NodeContextMenu, { id, top: 100, left: 100, onClose })
    )
  )
}

describe('NodeContextMenu — Story 2.12', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetNode.mockReturnValue({ type: 'dialogueNode' })
  })

  it('AC #1 : affiche le bouton "Éditer"', () => {
    renderMenu()
    expect(screen.getByText('Éditer')).toBeTruthy()
  })

  it('AC #2 : clic "Éditer" appelle setSelectedNode(id) puis onClose()', () => {
    const onClose = vi.fn()
    renderMenu('node-xyz', onClose)

    const editBtn = screen.getByText('Éditer').closest('button')!
    fireEvent.click(editBtn)

    expect(mockSetSelectedNode).toHaveBeenCalledWith('node-xyz')
    expect(onClose).toHaveBeenCalled()
  })

  it('AC #2 (Story 18.9) : clic "Éditer" demande l’édition du nœud via requestNodeEdit', () => {
    useGraphViewStore.getState().clearNodeEditRequest()
    renderMenu('node-xyz')

    fireEvent.click(screen.getByText('Éditer').closest('button')!)

    expect(useGraphViewStore.getState().nodeEditRequest).toBe('node-xyz')
  })

  it('AC #1 : "Éditer" apparaît avant "Générer" dans le DOM', () => {
    renderMenu()
    const buttons = screen.getAllByRole('menuitem')
    const editIdx = buttons.findIndex((b) => b.textContent?.includes('Éditer'))
    const genIdx = buttons.findIndex((b) => b.textContent?.includes('Générer'))
    expect(editIdx).toBeGreaterThanOrEqual(0)
    expect(genIdx).toBeGreaterThanOrEqual(0)
    expect(editIdx).toBeLessThan(genIdx)
  })

  it('barre de test (section Graphe de /) : « Générer » appelle son handler avec l’id de la barre', () => {
    mockGetNode.mockReturnValue({ type: 'testNode' })
    const onClose = vi.fn()
    const onGenerateFromTestNode = vi.fn()
    render(
      <ReactFlowProvider>
        <NodeContextMenu
          id="test-node-START-choice-0"
          top={0}
          left={0}
          onClose={onClose}
          onGenerateFromTestNode={onGenerateFromTestNode}
        />
      </ReactFlowProvider>
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Générer' }))
    expect(onGenerateFromTestNode).toHaveBeenCalledWith('test-node-START-choice-0')
    expect(onClose).toHaveBeenCalled()
  })

  it('« Générer » d’une réplique : emplacement à écrire demandé sur sa première cible ouverte (20.11 lot D)', () => {
    useGraphViewStore.getState().clearWriteSlotRequest()
    const onClose = vi.fn()
    renderMenu('START', onClose)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Générer' }))
    expect(useGraphViewStore.getState().writeSlotRequest).toMatchObject({ nodeId: 'START', choiceIndex: null, outcome: null })
    expect(mockSetSelectedNode).toHaveBeenCalledWith('START')
    expect(onClose).toHaveBeenCalled()
  })

  it('« Générer » d’une barre de test sans handler : « 4 ISSUES » de la réponse testée (20.11 lot D)', () => {
    useGraphViewStore.getState().clearWriteSlotRequest()
    mockGetNode.mockReturnValue({ type: 'testNode' })
    renderMenu('test-node-START-choice-1')
    fireEvent.click(screen.getByRole('menuitem', { name: 'Générer' }))
    expect(useGraphViewStore.getState().writeSlotRequest).toMatchObject({ nodeId: 'START', choiceIndex: 1, outcome: null })
  })

  it('« Supprimer » retire la réplique sans question (toast d’annulation, story 20.18 lot C)', () => {
    const onClose = vi.fn()
    renderMenu('node-xyz', onClose)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Supprimer' }))
    expect(mockRemoveNodes).toHaveBeenCalledWith(['node-xyz'])
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('AC #4.4 (non-régression) : options existantes toujours présentes', () => {
    renderMenu()
    expect(screen.getByText('Générer')).toBeTruthy()
    expect(screen.getByText('Voir le prompt')).toBeTruthy()
    expect(screen.getByText('Dupliquer')).toBeTruthy()
    expect(screen.getByText('Supprimer')).toBeTruthy()
  })
})

describe('NodeContextMenu — Voir le prompt', () => {
  const entry = () => screen.queryByRole('menuitem', { name: 'Voir le prompt' })

  beforeEach(() => {
    vi.clearAllMocks()
    mockGetNode.mockReturnValue({ type: 'dialogueNode' })
    useGraphViewStore.getState().closePromptViewer()
  })

  it('réplique générée : ouvre la fenêtre et ferme le menu', () => {
    useDiscussionStore.getState().setGenerated('forge', new Set(['node-abc']))
    const onClose = vi.fn()
    renderMenu('node-abc', onClose)
    fireEvent.click(entry()!)
    expect(useGraphViewStore.getState().promptViewerNodeId).toBe('node-abc')
    expect(onClose).toHaveBeenCalled()
    useGraphViewStore.getState().closePromptViewer()
  })

  it('réplique jamais générée : désactivée, avec la raison', () => {
    useDiscussionStore.getState().setGenerated('forge', new Set(['START']))
    renderMenu()
    expect(entry()).toBeDisabled()
    expect(entry()).toHaveAttribute('title', expect.stringContaining('Aucune génération enregistrée'))
  })

  it('invité : absente', () => {
    useAuthStore.setState({ user: { id: 2, username: 'invite', role: 'guest' } as never })
    renderMenu()
    expect(entry()).toBeNull()
  })
})

describe('NodeContextMenu — Régénérer en scène (story 20.11 lot C)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetNode.mockReturnValue({ type: 'dialogueNode' })
  })

  it('sans `onRegenerate` (hors scène, invité) : pas de « Régénérer »', () => {
    renderMenu()
    expect(screen.queryByText('Régénérer')).toBeNull()
  })

  it('« Régénérer » d’une réplique appelle `onRegenerate(id)` puis ferme le menu', () => {
    const onRegenerate = vi.fn()
    const onClose = vi.fn()
    render(
      React.createElement(
        ReactFlowProvider,
        null,
        React.createElement(NodeContextMenu, { id: 'node-r', top: 0, left: 0, onClose, onRegenerate }),
      ),
    )
    fireEvent.click(screen.getByTestId('node-context-regenerate'))
    expect(onRegenerate).toHaveBeenCalledWith('node-r')
    expect(onClose).toHaveBeenCalled()
  })

  it('« Versions » d’une réplique appelle `onOpenVersions(id)` puis ferme le menu (20.17)', () => {
    const onOpenVersions = vi.fn()
    const onClose = vi.fn()
    render(
      React.createElement(
        ReactFlowProvider,
        null,
        React.createElement(NodeContextMenu, { id: 'node-v', top: 0, left: 0, onClose, onOpenVersions }),
      ),
    )
    fireEvent.click(screen.getByTestId('node-context-versions'))
    expect(onOpenVersions).toHaveBeenCalledWith('node-v')
    expect(onClose).toHaveBeenCalled()
  })

  it('« Comparer avec… » d’une réplique, invité compris, appelle `onCompareWith(id)` puis ferme le menu (12.2)', () => {
    useAuthStore.setState({ isAuthenticated: false, user: null })
    const onCompareWith = vi.fn()
    const onClose = vi.fn()
    render(
      React.createElement(
        ReactFlowProvider,
        null,
        React.createElement(NodeContextMenu, { id: 'node-v', top: 0, left: 0, onClose, onCompareWith }),
      ),
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Comparer avec…' }))
    expect(onCompareWith).toHaveBeenCalledWith('node-v')
    expect(onClose).toHaveBeenCalled()
  })

  it('« Comparer avec… » absent d’une barre de test et hors scène (12.2)', () => {
    renderMenu()
    expect(screen.queryByTestId('node-context-compare')).toBeNull()
    mockGetNode.mockReturnValue({ type: 'testNode' })
    render(
      React.createElement(
        ReactFlowProvider,
        null,
        React.createElement(NodeContextMenu, { id: 't', top: 0, left: 0, onClose: vi.fn(), onCompareWith: vi.fn() }),
      ),
    )
    expect(screen.queryByTestId('node-context-compare')).toBeNull()
  })

  it('sans `onOpenVersions` (hors scène) : pas de « Versions »', () => {
    renderMenu()
    expect(screen.queryByTestId('node-context-versions')).toBeNull()
  })
})

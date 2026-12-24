/**
 * Stories 20.2 et 20.7 : en scène, le canvas dessine les cartes de texte, pose le palier à
 * `onMoveEnd` et ne glisse une carte que par son en-tête.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest'
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import {
  ReactFlowProvider,
  useReactFlow,
  useStoreApi,
  type Connection,
  type Edge,
  type Node,
  type ReactFlowInstance,
  type Viewport,
} from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { DialogueNode } from '../components/graph/nodes'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { UnreachedFrameNode } from '../components/graph/nodes/UnreachedFrameNode'
import { UNREACHED_FRAME_NODE_TYPE } from '../utils/unreachedGroups'
import { useGraphStore } from '../store/graphStore'
import { buildSavePayload } from '../store/slices/persistenceSlice'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { useWriteSlotStore } from '../store/writeSlotStore'
import { redesignOutcome, redesignState } from '../theme/redesignTokens'
import { documentToGraph } from '../utils/documentToGraph'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { revealTallCardViewportY, textCardNodeSize, TEXT_CARD_DRAG_HANDLE_CLASS } from '../utils/textCardLayout'

interface CapturedProps {
  nodes: Node[]
  edges: Edge[]
  nodeTypes: Record<string, unknown>
  onMove: (event: unknown, viewport: Viewport) => void
  onMoveEnd?: (event: unknown, viewport: Viewport) => void
  onConnect: (connection: Connection) => void
  onConnectStart: (event: unknown, params: { nodeId: string; handleId: string }) => void
  onConnectEnd: (event: unknown) => void
}

let captured: CapturedProps

vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  const ActualReactFlow = mod.default
  return {
    ...mod,
    default: function CapturingReactFlow(props: Record<string, unknown>) {
      captured = props as unknown as CapturedProps
      return React.createElement(ActualReactFlow, props)
    },
  }
})

const document = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      line: 'Bonjour',
      choices: [{ choiceId: 'c0', text: 'Tester', test: 'Raison:12', testSuccessNode: 'node-a' }],
    },
    { id: 'node-a', line: 'Réussi' },
  ],
}

let instance: ReactFlowInstance
let flowStore: ReturnType<typeof useStoreApi>

function CaptureInstance() {
  instance = useReactFlow()
  flowStore = useStoreApi()
  return null
}

const renderCanvas = () =>
  render(
    <ReactFlowProvider>
      <GraphCanvas />
      <CaptureInstance />
    </ReactFlowProvider>
  )

/** Le zoom passe par une transition d3 que jsdom ne joue pas : on pose la transformation. */
const zoomTo = (zoom: number) => {
  act(() => flowStore.setState({ transform: [0, 0, zoom] }))
  expect(instance.getZoom()).toBe(zoom)
}

const gesture = { type: 'wheel' }
const byId = (id: string) => captured.nodes.find((n) => n.id === id) as Node

describe('GraphCanvas — cartes de texte de la scène (stories 20.2, 20.7)', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    }
  })

  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState(documentToGraph(document, undefined))
    useGraphViewStore.setState({ zoomTier: 'write' })
    useUiLayoutStore.setState({ textCards: true })
  })

  afterEach(() => {
    useUiLayoutStore.setState({ textCards: false })
    vi.useRealTimers()
  })

  it('hors scène : carte actuelle, nœuds de test, aucune poignée ni onMoveEnd', () => {
    useUiLayoutStore.setState({ textCards: false })
    renderCanvas()
    expect(captured.nodeTypes.dialogueNode).toBe(DialogueNode)
    expect(captured.nodes.some((n) => n.type === 'testNode')).toBe(true)
    expect(captured.nodes.every((n) => n.dragHandle === undefined)).toBe(true)
    expect(captured.onMoveEnd).toBeUndefined()
  })

  it('en scène : cartes de texte glissées par l’en-tête, aucune barre de test, liens sans étiquette', () => {
    renderCanvas()
    expect(captured.nodeTypes.dialogueNode).toBe(TextCardNode)
    expect(captured.nodes.map((n) => n.id).sort()).toEqual(['START', 'node-a'])
    const card = captured.nodes.find((n) => n.id === 'START')
    expect(card?.dragHandle).toBe(`.${TEXT_CARD_DRAG_HANDLE_CLASS}`)
    expect(captured.edges.map((e) => [e.source, e.sourceHandle, e.target])).toEqual([
      ['START', 'choice:c0:success', 'node-a'],
    ])
    // La barre reste dans le store, d'où l'id du lien dessiné.
    const { nodes, edges } = useGraphStore.getState()
    expect(nodes.some((n) => n.type === 'testNode')).toBe(true)
    expect(edges.some((e) => e.id === captured.edges[0].id)).toBe(true)
    expect(captured.edges.every((e) => e.label == null)).toBe(true)
  })

  it('onMove sans onMoveEnd : palier inchangé ; onMoveEnd le pose', () => {
    vi.useFakeTimers()
    renderCanvas()
    act(() => captured.onMove(gesture, { x: 0, y: 0, zoom: 0.2 }))
    zoomTo(0.2)
    act(() => {
      vi.advanceTimersByTime(1000)
    })
    expect(useGraphViewStore.getState().zoomTier).toBe('write')

    act(() => captured.onMoveEnd?.(gesture, { x: 0, y: 0, zoom: 0.5 }))
    expect(useGraphViewStore.getState().zoomTier).toBe('read')
    act(() => captured.onMoveEnd?.(gesture, { x: 0, y: 0, zoom: 0.2 }))
    expect(useGraphViewStore.getState().zoomTier).toBe('situate')
  })

  it('un zoom programmé, sans geste, pose le palier', () => {
    vi.useFakeTimers()
    renderCanvas()
    zoomTo(0.5)
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(useGraphViewStore.getState().zoomTier).toBe('read')
  })

  it('une sélection ne reconstruit que les nœuds touchés, une validation tous les concernés', () => {
    renderCanvas()
    const start = byId('START')
    const other = byId('node-a')
    const edges = captured.edges

    act(() => useGraphStore.getState().setSelectedNode('START'))
    expect(byId('START')).not.toBe(start)
    expect(byId('START').selected).toBe(true)
    expect(byId('START').dragHandle).toBe(`.${TEXT_CARD_DRAG_HANDLE_CLASS}`)
    expect(byId('node-a')).toBe(other)
    expect(captured.edges.map((e) => e.id)).toEqual(edges.map((e) => e.id))

    act(() =>
      useGraphStore.setState({
        validationErrors: [
          { type: 'missing_display_name', node_id: 'node-a', message: 'x', severity: 'error' },
        ],
      })
    )
    expect(byId('node-a').data.validationErrors).toHaveLength(1)
    act(() => useGraphStore.setState({ highlightedNodeIds: ['node-a'] }))
    expect(byId('node-a').data.isHighlighted).toBe(true)

    act(() => useGraphStore.setState({ highlightedCycleNodes: ['START'] }))
    expect(byId('START').style?.border).toBe(`3px solid ${redesignState.cycleBorder}`)
    act(() => useGraphStore.setState({ highlightedCycleNodes: [] }))
    expect(byId('START').style?.border).toBeUndefined()

    const storeEdges = useGraphStore.getState().edges
    const color = byId('node-a').data.incomingEdgeColor
    expect(color).toBeDefined()
    act(() => useGraphStore.setState({ edges: storeEdges.filter((e) => e.target !== 'node-a') }))
    expect(byId('node-a').data.incomingEdgeColor).toBeUndefined()
    act(() => useGraphStore.setState({ edges: storeEdges }))
    expect(byId('node-a').data.incomingEdgeColor).toBe(color)
  })

  it('les positions du glisser en cours ne changent que les nœuds déplacés', () => {
    renderCanvas()
    const before = captured.nodes
    const beforeById = (id: string) => before.find((n) => n.id === id) as Node
    act(() => useGraphViewStore.getState().setDragPositions({ START: { x: 42, y: 24 } }))

    expect(byId('START')).toMatchObject({ id: 'START', position: { x: 42, y: 24 } })
    expect(byId('START').data).toBe(beforeById('START').data)
    expect(byId('node-a')).toBe(beforeById('node-a'))

    act(() => useGraphViewStore.getState().setDragPositions(null))
    expect(captured.nodes).toBe(before)
  })

  it('une carte plus haute que la vue défile en vue, son haut sous le bord', () => {
    const base = { cardHeight: 1200, zoom: 1, paneHeight: 800 }
    expect(revealTallCardViewportY({ ...base, cardY: 500, viewportY: -900 })).toBe(-480)
    expect(revealTallCardViewportY({ ...base, cardY: 500, viewportY: 100 })).toBe(-480)
    expect(revealTallCardViewportY({ ...base, cardY: 500, viewportY: -400 })).toBeNull()
    expect(revealTallCardViewportY({ ...base, cardHeight: 600, cardY: 500, viewportY: -900 })).toBeNull()
    expect(revealTallCardViewportY({ ...base, paneHeight: 0, cardY: 500, viewportY: -900 })).toBeNull()
  })

  describe('issues de test et liens lointains (story 20.8)', () => {
    const doc = {
      schemaVersion: '1.1.0',
      nodes: [
        {
          id: 'START',
          line: 'Bonjour',
          choices: [
            {
              choiceId: 'c0',
              text: 'Tester',
              test: 'Raison:12',
              testCriticalFailureNode: 'a',
              testFailureNode: 'a',
              testSuccessNode: 'b',
              testCriticalSuccessNode: 'c',
            },
            { choiceId: 'c1', text: 'Vide', test: 'Force:9' },
          ],
        },
        { id: 'a', title: 'Raté', line: 'Raté' },
        { id: 'b', title: 'Réussi', line: 'Réussi', choices: [{ choiceId: 'b0', text: 'Encore', targetNode: 'START' }] },
        { id: 'c', title: 'Brillant', line: 'Brillant' },
      ],
    }
    const choice = (index = 0) =>
      (useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data.choices as Array<Record<string, unknown>>)[index]
    const outcomes = () =>
      captured.edges
        .filter((e) => e.source === 'START')
        .map((e) => [e.sourceHandle, e.target, e.style?.stroke])
    const drop = (handleId: string) => {
      // jsdom ne sait pas dire ce qui est sous le pointeur : ici, le vide.
      window.document.elementFromPoint = () => null
      act(() => captured.onConnectStart({}, { nodeId: 'START', handleId }))
      act(() => captured.onConnectEnd(new MouseEvent('mouseup', { clientX: 5, clientY: 5 })))
    }

    beforeEach(() => {
      const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
      useGraphStore.setState({
        ...documentToGraph(doc, layout as never),
        document: doc,
        layout,
        undoStack: [],
        redoStack: [],
      })
      useGraphViewStore.getState().clearWriteSlotRequest()
      useGraphViewStore.getState().clearFocus()
    })

    it('4 liens colorés, deux vers la même carte restent distincts', () => {
      renderCanvas()
      expect(outcomes()).toEqual([
        ['choice:c0:critical-failure', 'a', redesignOutcome.criticalFailure],
        ['choice:c0:failure', 'a', redesignOutcome.failure],
        ['choice:c0:success', 'b', redesignOutcome.success],
        ['choice:c0:critical-success', 'c', redesignOutcome.criticalSuccess],
      ])
      expect(new Set(captured.edges.map((e) => e.id)).size).toBe(captured.edges.length)
      expect(byId('a').data.incomingOutcomes).toEqual(['critical-failure', 'failure'])
    })

    it.each(['write', 'read', 'situate'] as const)('palier %s : aucun lien ne disparaît', (zoomTier) => {
      useGraphViewStore.setState({ zoomTier })
      renderCanvas()
      expect(captured.edges).toHaveLength(5)
      const strokes = new Set(outcomes().map(([, , stroke]) => stroke))
      expect(strokes.size).toBe(zoomTier === 'situate' ? 1 : 4)
    })

    it('palier « situer », carte sélectionnée : ses issues restent neutres', () => {
      useGraphViewStore.setState({ zoomTier: 'situate' })
      renderCanvas()
      const before = outcomes()
      act(() => useGraphStore.getState().setSelectedNode('START'))
      expect(outcomes()).toEqual(before)
    })

    it('renvoi vers l’ouverture : bout de gouttière nommé d’après la carte, qui suit son titre', () => {
      renderCanvas()
      const far = () => captured.edges.find((e) => e.source === 'b')!
      expect(far().type).toBe('gutter')
      expect(captured.edges.filter((e) => e.type === 'gutter')).toHaveLength(1)
      act(() => useGraphStore.getState().updateNode('START', { data: { title: 'Le seuil' } } as never))
      expect((far().data as { gutter: { title: string } }).gutter.title).toBe('Le seuil')
    })

    it('carte d’arrivée supprimée : l’issue se vide, CTRL+Z la rétablit', () => {
      renderCanvas()
      act(() => useGraphStore.getState().deleteNode('b'))
      expect(outcomes().map(([, target]) => target)).toEqual(['a', 'a', 'c'])
      expect(choice().testSuccessNode).toBeUndefined()
      const saved = (buildSavePayload(useGraphStore.getState()).document as typeof doc).nodes[0].choices![0]
      expect(saved).toMatchObject({ testCriticalFailureNode: 'a', testFailureNode: 'a', testCriticalSuccessNode: 'c' })
      expect(saved).not.toHaveProperty('testSuccessNode')
      act(() => useGraphStore.getState().undo())
      expect(outcomes()).toHaveLength(4)
      expect(choice().testSuccessNode).toBe('b')
      expect(byId('START').data.absentTargets).toEqual([])
    })

    it('lien d’issue supprimé : seule cette issue se vide', () => {
      renderCanvas()
      const edge = captured.edges.find((e) => e.sourceHandle === 'choice:c0:failure')!
      act(() => useGraphStore.getState().disconnectNodes(edge.id))
      expect(choice()).toMatchObject({ testCriticalFailureNode: 'a', testSuccessNode: 'b', testCriticalSuccessNode: 'c' })
      expect(choice().testFailureNode).toBeUndefined()
      expect(outcomes()).toHaveLength(3)
    })

    it('tirer un port d’issue vers une carte relie cette issue, en une étape d’annulation', () => {
      renderCanvas()
      act(() => captured.onConnect({ source: 'START', sourceHandle: 'choice:c0:failure', target: 'c', targetHandle: null }))
      expect(choice()).toMatchObject({ testFailureNode: 'c', testCriticalFailureNode: 'a' })
      act(() => useGraphStore.getState().undo())
      expect(choice().testFailureNode).toBe('a')
    })

    it('port unique « 4 ISSUES » vers une carte : l’issue se demande, puis se relie', () => {
      renderCanvas()
      act(() => captured.onConnect({ source: 'START', sourceHandle: 'choice:c1', target: 'b', targetHandle: null }))
      expect(choice(1).testSuccessNode).toBeUndefined()
      expect(choice(1).targetNode).toBeUndefined()
      expect(screen.getByRole('dialog', { name: 'Quelle issue du test relier ?' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Réussite' }))
      expect(choice(1).testSuccessNode).toBe('b')
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('réponse en partie écrite : l’issue écrite annonce qu’elle sera remplacée', () => {
      useGraphViewStore.setState({ zoomTier: 'read' })
      renderCanvas()
      act(() => useGraphStore.getState().linkTestOutcome('START', 1, 'success', 'a'))
      act(() => captured.onConnect({ source: 'START', sourceHandle: 'choice:c1', target: 'b', targetHandle: null }))
      const names = screen.getAllByRole('button', { name: /^(Échec|Réussite)/ }).map((b) => b.getAttribute('aria-label'))
      expect(names).toEqual([
        'Échec critique',
        'Échec',
        'Réussite, déjà écrite : sa suite sera remplacée',
        'Réussite critique',
      ])
    })

    it('choix de l’issue au clavier : SUPPR et RETOUR ARRIÈRE y restent, ÉCHAP ferme et rend le focus', () => {
      const onWindowKey = vi.fn()
      const previous = window.document.createElement('button')
      window.document.body.appendChild(previous)
      previous.focus()
      renderCanvas()
      act(() => useGraphStore.getState().setSelectedNode('c'))
      window.addEventListener('keydown', onWindowKey)
      try {
        act(() => captured.onConnect({ source: 'START', sourceHandle: 'choice:c1', target: 'b', targetHandle: null }))
        const first = screen.getByRole('button', { name: 'Échec critique' })
        expect(first).toHaveFocus()
        for (const key of ['Delete', 'Backspace']) {
          fireEvent.keyDown(first, { key, code: key })
          fireEvent.keyUp(first, { key, code: key })
        }
        expect(onWindowKey).not.toHaveBeenCalled()
        expect(useGraphStore.getState().nodes.some((n) => n.id === 'c')).toBe(true)

        fireEvent.keyDown(first, { key: 'Escape', code: 'Escape' })
        expect(screen.queryByRole('dialog')).toBeNull()
        expect(previous).toHaveFocus()

        // Témoin : hors de la fenêtre, la même touche supprime bien la carte sélectionnée.
        fireEvent.keyDown(window.document.body, { key: 'Backspace', code: 'Backspace' })
        expect(useGraphStore.getState().nodes.some((n) => n.id === 'c')).toBe(false)
      } finally {
        window.removeEventListener('keydown', onWindowKey)
        previous.remove()
      }
    })

    it('port unique lâché dans le vide : l’issue, puis le menu ; nœud vide relié en une étape', () => {
      renderCanvas()
      const count = useGraphStore.getState().nodes.length
      drop('choice:c1')
      fireEvent.click(screen.getByRole('button', { name: 'Échec' }))
      fireEvent.click(screen.getByRole('button', { name: /nœud vide/i }))
      const target = choice(1).testFailureNode as string
      expect(useGraphStore.getState().nodes.some((n) => n.id === target)).toBe(true)
      act(() => useGraphStore.getState().undo())
      expect(useGraphStore.getState().nodes).toHaveLength(count)
      expect(choice(1).testFailureNode).toBeUndefined()
    })

    it('lâché dans le vide, « Relier à… » : la réplique cherchée par son nom, en une étape', () => {
      renderCanvas()
      drop('choice:c0:failure')
      fireEvent.click(screen.getByRole('button', { name: 'Relier à…' }))
      const search = screen.getByRole('combobox', { name: 'Relier à' })
      expect(search).toHaveFocus()
      fireEvent.change(search, { target: { value: 'brillant' } })
      fireEvent.keyDown(search, { key: 'Enter' })
      expect(choice()).toMatchObject({ testFailureNode: 'c', testSuccessNode: 'b' })
      expect(screen.queryByRole('dialog')).toBeNull()
      act(() => useGraphStore.getState().undo())
      expect(choice().testFailureNode).toBe('a')
    })

    // La liste vit dans `body`, hors du canvas : l'appui n'est pas un clic au-dehors de la fenêtre.
    it.each(['mouse', 'touch'])('« Relier à… » d’un lien lâché : la réplique se choisit aussi au pointeur (%s)', (pointerType) => {
      renderCanvas()
      drop('choice:c0:failure')
      fireEvent.click(screen.getByRole('button', { name: 'Relier à…' }))
      const option = () => screen.getByRole('option', { name: /Brillant/ })
      fireEvent(option(), new PointerEvent('pointerdown', { bubbles: true, pointerType }))
      fireEvent.mouseDown(option())
      fireEvent.click(option())
      expect(choice()).toMatchObject({ testFailureNode: 'c', testSuccessNode: 'b' })
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('lâché dans le vide, « Nœud vide » : la carte créée seule sélectionnée, curseur dans sa réplique (story 18.9)', () => {
      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphStore.setState({ canEditDocument: true, selectedNodeId: 'START', selectedNodeIds: ['START', 'a'] })
      renderCanvas()
      drop('choice:c1')
      fireEvent.click(screen.getByRole('button', { name: 'Échec' }))
      fireEvent.click(screen.getByRole('button', { name: /nœud vide/i }))
      const target = choice(1).testFailureNode as string
      expect(useGraphStore.getState().selectedNodeIds).toEqual([target])
      const field = window.document.querySelector('textarea[aria-label^="Réplique"]') as HTMLTextAreaElement
      expect(field).toHaveFocus()
      expect(window.document.querySelector(`.react-flow__node[data-id="${target}"]`)).toContainElement(field)
    })

    it('port d’issue lâché dans le vide, « Générer » : l’emplacement s’ouvre sur cette issue seule (20.11 lot B)', () => {
      useWriteSlotStore.getState().reset()
      useGraphStore.setState({ documentId: 'scene-drop' })
      renderCanvas()
      drop('choice:c1')
      fireEvent.click(screen.getByRole('button', { name: 'Échec' }))
      fireEvent.click(screen.getByRole('button', { name: /Générer l’issue Échec/ }))
      expect(useWriteSlotStore.getState().graphSlot?.target).toMatchObject({
        parentNodeId: 'START',
        choiceIndex: 1,
        outcome: 'failure',
      })
      expect(useGraphViewStore.getState().writeSlotRequest).toBeNull()
      useWriteSlotStore.getState().reset()
    })

    it('tout écrit : le menu ne propose pas de générer', () => {
      renderCanvas()
      drop('choice:c0:failure')
      expect(screen.getByRole('button', { name: /nœud vide/i })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Générer/ })).toBeNull()
    })

    it('une barre ne se sélectionne pas : sa carte la remplace, et porte ses problèmes', () => {
      renderCanvas()
      act(() => useGraphStore.getState().setSelectedNode('test-node-START-choice-0'))
      expect(useGraphStore.getState().selectedNodeId).toBe('START')
      act(() =>
        useGraphStore.setState({
          validationErrors: [
            { type: 'x', node_id: 'test-node-START-choice-0', message: 'x', severity: 'error' } as never,
          ],
        })
      )
      expect(byId('START').data.validationErrors).toHaveLength(1)
    })

    it('problème d’une barre nommée d’après la réponse (`test:<choiceId>`) : sur sa carte', () => {
      renderCanvas()
      act(() =>
        useGraphStore.setState({
          validationErrors: [{ type: 'x', node_id: 'test:c0', message: 'x', severity: 'error' } as never],
        })
      )
      expect(byId('START').data.validationErrors).toHaveLength(1)
    })

    it('écrire dans une réplique ne refait aucun lien (20.2)', () => {
      renderCanvas()
      const before = captured.edges
      act(() => useGraphStore.getState().updateNode('c', { data: { line: 'Brillant !' } } as never))
      captured.edges.forEach((edge, index) => expect(edge).toBe(before[index]))
    })
  })

  describe('chrome de la scène (lot B, board `Graphe`)', () => {
    // jsdom mesure 0 px : sans largeur, le canvas passe pour étroit (compteur seul, pas de carte).
    const clientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    beforeEach(() => {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1400 })
    })
    afterEach(() => {
      if (clientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', clientWidth)
    })

    it('barrette « 100 % · ÉCRIRE », carte « CARTE · n RÉPLIQUES » du document, pas de bouton Carte', () => {
      act(() => useGraphStore.setState({ document }))
      renderCanvas()
      expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('100 % · ÉCRIRE')
      expect(screen.getByRole('button', { name: 'AJUSTER' })).toBeInTheDocument()
      expect(captured.nodes).toHaveLength(2)
      expect(screen.getByTestId('graph-scene-minimap-title')).toHaveTextContent('CARTE · 2 RÉPLIQUES')
      expect(screen.queryByTestId('graph-minimap-toggle')).toBeNull()
    })

    // Story 18.11 : chrome de la scène, hors de l'image exportée (`graphExport.ts`).
    it('barrette de zoom et cadre de la carte marqués `data-export-exclude`, canvas large ou étroit', () => {
      const { unmount } = renderCanvas()
      for (const bar of screen.getAllByTestId('graph-zoom-bar')) expect(bar).toHaveAttribute('data-export-exclude')
      expect(screen.getByTestId('graph-scene-minimap')).toHaveAttribute('data-export-exclude')
      unmount()
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 320 })
      renderCanvas()
      for (const bar of screen.getAllByTestId('graph-zoom-bar')) expect(bar).toHaveAttribute('data-export-exclude')
    })

    it('le palier suit `zoomTier`', () => {
      renderCanvas()
      act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
      expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('· LIRE')
      act(() => useGraphViewStore.setState({ zoomTier: 'situate' }))
      expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('· SITUER')
    })

    it('hors scène : barrette d’origine avec « Carte », sans palier', () => {
      useUiLayoutStore.setState({ textCards: false })
      renderCanvas()
      expect(screen.getByTestId('graph-zoom-level').textContent).toBe('100 %')
      expect(screen.getByTestId('graph-minimap-toggle')).toBeInTheDocument()
      expect(screen.queryByTestId('graph-scene-minimap')).toBeNull()
    })

    it('canvas étroit : compteur et palier seuls, ni boutons ni carte', () => {
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 320 })
      renderCanvas()
      expect(screen.getByTestId('graph-zoom-level')).toHaveTextContent('100 % · ÉCRIRE')
      expect(screen.queryByRole('button', { name: 'AJUSTER' })).toBeNull()
      expect(screen.queryByTestId('graph-scene-minimap')).toBeNull()
    })
  })

  describe('jamais atteintes (lot B, board `Paliers`)', () => {
    const withOrphans = {
      schemaVersion: '1.1.0',
      nodes: [
        ...document.nodes,
        { id: 'lost-1', line: 'Perdue', choices: [{ choiceId: 'l1', text: 'Encore', targetNode: 'lost-2' }] },
        { id: 'lost-2', line: 'Perdue aussi' },
      ],
    }

    beforeEach(() => {
      useGraphStore.setState({ ...documentToGraph(withOrphans, undefined), document: withOrphans })
    })

    const frames = () => captured.nodes.filter((n) => n.type === UNREACHED_FRAME_NODE_TYPE)

    it('palier « situer » : un cadre par paquet, libellé « ▲ JAMAIS ATTEINTES — 2 », inerte', () => {
      renderCanvas()
      expect(captured.nodeTypes[UNREACHED_FRAME_NODE_TYPE]).toBe(UnreachedFrameNode)
      expect(frames()).toEqual([])
      act(() => useGraphViewStore.setState({ zoomTier: 'situate' }))
      expect(frames()).toHaveLength(1)
      expect(frames()[0]).toMatchObject({ data: { count: 2 }, selectable: false, draggable: false, connectable: false })
      expect(screen.getByText('▲ JAMAIS ATTEINTES — 2')).toBeInTheDocument()
    })

    it('paliers « écrire » et « lire » : aucun cadre', () => {
      renderCanvas()
      act(() => useGraphViewStore.setState({ zoomTier: 'read' }))
      expect(frames()).toEqual([])
    })

    it('tout atteint : aucun cadre, même au palier « situer »', () => {
      useGraphStore.setState({ ...documentToGraph(document, undefined), document })
      useGraphViewStore.setState({ zoomTier: 'situate' })
      renderCanvas()
      expect(frames()).toEqual([])
    })

    it('réplique non atteinte à choix testé : le cadre s’arrête à la carte', () => {
      const withTestedOrphan = {
        schemaVersion: '1.1.0',
        nodes: [
          ...document.nodes,
          {
            id: 'lost-t',
            line: 'Perdue, avec un test',
            choices: [{ choiceId: 't1', text: 'Tenter', test: 'Raison+Artisanat:12' }],
          },
        ],
      }
      useGraphStore.setState({ ...documentToGraph(withTestedOrphan, undefined), document: withTestedOrphan })
      useGraphViewStore.setState({ zoomTier: 'situate' })
      renderCanvas()
      const card = captured.nodes.find((n) => n.id === 'lost-t')
      expect(card).toBeDefined()
      const [frame] = frames()
      expect(frame).toBeDefined()
      const style = frame.style as { width: number; height: number }
      const cardSize = textCardNodeSize(card!)
      expect(frame.position).toEqual(card!.position)
      expect(style).toMatchObject(cardSize)
    })

    it('les changements de React Flow sur un cadre n’atteignent pas le store', () => {
      useGraphViewStore.setState({ zoomTier: 'situate' })
      renderCanvas()
      const onNodesChange = (captured as unknown as { onNodesChange: (c: unknown[]) => void }).onNodesChange
      const before = useGraphStore.getState().selectedNodeIds
      act(() => onNodesChange([{ type: 'select', id: frames()[0].id, selected: true }]))
      expect(useGraphStore.getState().selectedNodeIds).toBe(before)
    })
  })

  describe('clavier sur la carte et création (story 18.9)', () => {
    const wrapper = (id = 'START') =>
      window.document.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement
    const openLine = () => window.document.querySelector('textarea[aria-label^="Réplique"]')
    // jsdom ne mesure pas le canvas, `onInit` ne part pas : l'instance se pose à la main.
    const spyCenter = () => {
      act(() => useGraphViewStore.getState().registerReactFlowInstance(instance))
      return vi.spyOn(instance, 'setCenter')
    }

    beforeEach(() => {
      useGraphStore.setState({ selectedNodeId: null, selectedNodeIds: [], canEditDocument: true })
      useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
      useGraphViewStore.getState().clearNodeEditRequest()
    })
    afterEach(() => useGraphViewStore.getState().registerReactFlowInstance(null))

    it('la carte porte la classe de son anneau de focus ; recevoir le focus ne change rien', () => {
      renderCanvas()
      expect(byId('START').className).toBe('dg-text-card')
      act(() => wrapper().focus())
      expect(wrapper()).toHaveFocus()
      expect(useGraphStore.getState().selectedNodeIds).toEqual([])
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    })

    it('ENTRÉE à 50 % : vue à 100 % centrée sur la carte, carte seule sélectionnée, réplique ouverte curseur en fin', () => {
      renderCanvas()
      zoomTo(0.5)
      useGraphStore.setState({ selectedNodeId: 'node-a', selectedNodeIds: ['node-a', 'START'] })
      const setCenter = spyCenter()
      act(() => wrapper().focus())
      expect(fireEvent.keyDown(wrapper(), { key: 'Enter' })).toBe(false)
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(setCenter).toHaveBeenCalledTimes(1)
      expect(setCenter.mock.calls[0][2]).toEqual({ zoom: 1, duration: 0 })
      const field = openLine() as HTMLTextAreaElement
      expect(field).toHaveFocus()
      expect(field.selectionStart).toBe(field.value.length)
    })

    it('ESPACE au palier « écrire » : même entrée, la vue ne bouge pas', () => {
      renderCanvas()
      const setCenter = spyCenter()
      act(() => wrapper().focus())
      fireEvent.keyDown(wrapper(), { key: ' ' })
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(setCenter).not.toHaveBeenCalled()
      expect(openLine()).toHaveFocus()
    })

    it('ESPACE sur une carte focalisée par un clic : la touche reste au panoramique, rien ne s’ouvre', () => {
      renderCanvas()
      const card = wrapper()
      act(() => card.focus())
      const matches = Element.prototype.matches
      vi.spyOn(card, 'matches').mockImplementation(function (this: Element, selector: string) {
        return selector === ':focus-visible' ? false : matches.call(this, selector)
      })
      fireEvent.keyDown(card, { key: ' ' })
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      expect(openLine()).toBeNull()
      // ENTRÉE n'est pas concernée.
      fireEvent.keyDown(card, { key: 'Enter' })
      expect(openLine()).toHaveFocus()
    })

    it('ÉCHAP sur la carte sans rien de sélectionné : la touche continue vers les gestionnaires globaux', () => {
      renderCanvas()
      const seen = vi.fn()
      window.addEventListener('keydown', seen)
      try {
        act(() => wrapper().focus())
        expect(fireEvent.keyDown(wrapper(), { key: 'Escape' })).toBe(true)
        expect(seen).toHaveBeenCalledTimes(1)
      } finally {
        window.removeEventListener('keydown', seen)
      }
    })

    it('ENTRÉE tenue en sortant du locuteur : la répétition sur la carte ne rouvre rien', () => {
      renderCanvas()
      act(() => useGraphStore.getState().setSelectedNode('START'))
      fireEvent.click(wrapper().querySelector('[data-testid="dialogue-speaker-read"]') as HTMLElement)
      const speaker = wrapper().querySelector('input') as HTMLInputElement
      expect(speaker).toHaveFocus()
      fireEvent.keyDown(speaker, { key: 'Enter' })
      expect(wrapper()).toHaveFocus()
      fireEvent.keyDown(wrapper(), { key: 'Enter', repeat: true })
      expect(wrapper().querySelector('input, textarea')).toBeNull()
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    })

    it('ÉCHAP sur la carte : désélection, le focus reste sur la carte', () => {
      renderCanvas()
      fireEvent.keyDown(wrapper(), { key: 'Enter' })
      fireEvent.keyDown(openLine() as HTMLElement, { key: 'Escape' })
      expect(wrapper()).toHaveFocus()
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      fireEvent.keyDown(wrapper(), { key: 'Escape' })
      expect(useGraphStore.getState().selectedNodeIds).toEqual([])
      expect(wrapper()).toHaveFocus()
    })

    it('invité : ENTRÉE sélectionne, n’ouvre rien, la vue ne bouge pas même à 50 %', () => {
      useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest' } as never })
      renderCanvas()
      zoomTo(0.5)
      const setCenter = spyCenter()
      fireEvent.keyDown(wrapper(), { key: 'Enter' })
      expect(setCenter).not.toHaveBeenCalled()
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      expect(openLine()).toBeNull()
    })

    it('la carte en écriture reste au palier « écrire » ; les autres suivent le zoom', () => {
      renderCanvas()
      fireEvent.keyDown(wrapper(), { key: 'Enter' })
      act(() => useGraphViewStore.setState({ zoomTier: 'situate' }))
      const tierOf = (id: string) =>
        wrapper(id).querySelector('[data-testid="graph-node-content"]')?.getAttribute('data-tier')
      expect(tierOf('START')).toBe('write')
      expect(tierOf('node-a')).toBe('situate')
      expect(openLine()).toHaveFocus()
    })

    it('menu du fond, « Nouveau nœud » : la carte créée seule sélectionnée, curseur dans sa réplique', () => {
      renderCanvas()
      const before = new Set(useGraphStore.getState().nodes.map((n) => n.id))
      const onPaneContextMenu = (captured as unknown as { onPaneContextMenu: (e: unknown) => void }).onPaneContextMenu
      act(() => onPaneContextMenu({ preventDefault: () => {}, clientX: 40, clientY: 40 }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Nouveau nœud' }))
      const created = useGraphStore.getState().nodes.find((n) => !before.has(n.id))!
      expect(useGraphStore.getState().selectedNodeIds).toEqual([created.id])
      expect(openLine()).toHaveFocus()
      expect(wrapper(created.id)).toContainElement(openLine() as HTMLElement)
    })

    describe('TAB entre cartes (lot B)', () => {
      const flowDoc = {
        schemaVersion: '1.1.0',
        nodes: [
          {
            id: 'START',
            line: 'Bonjour',
            choices: [
              { choiceId: 'c0', text: 'Haut', targetNode: 'node-up' },
              { choiceId: 'c1', text: 'Bas', targetNode: 'node-down' },
            ],
          },
          { id: 'node-down', line: 'En bas' },
          { id: 'node-up', line: 'En haut' },
        ],
      }
      const positions = { START: { x: 0, y: 0 }, 'node-up': { x: 600, y: -300 }, 'node-down': { x: 600, y: 300 } }
      let before: HTMLButtonElement
      let after: HTMLButtonElement
      const register = () => act(() => useGraphViewStore.getState().registerReactFlowInstance(instance))
      const keyboardFocus = (element: HTMLElement) => {
        fireEvent.keyDown(window, { key: 'Tab' })
        act(() => element.focus())
      }
      /** Focus au pointeur : jamais redirigé. */
      const pointerFocus = (element: HTMLElement) => {
        fireEvent.mouseDown(element)
        act(() => element.focus())
      }
      const tabFrom = (element: HTMLElement, shiftKey = false) => fireEvent.keyDown(element, { key: 'Tab', shiftKey })

      beforeEach(() => {
        const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: positions })
        useGraphStore.setState({ ...documentToGraph(flowDoc, layout as never), document: flowDoc, layout })
        before = window.document.createElement('button')
        after = window.document.createElement('button')
      })
      afterEach(() => {
        before.remove()
        after.remove()
      })

      const renderWithNeighbours = () => {
        const view = renderCanvas()
        view.container.before(before)
        view.container.after(after)
        register()
        return view
      }

      it('TAB et MAJ+TAB suivent l’ordre du flux, pas celui du DOM ; rien n’est sélectionné', () => {
        renderWithNeighbours()
        // Le DOM suit l'ordre du document (« node-down » avant « node-up ») ; le flux, la hauteur.
        const domOrder = Array.from(window.document.querySelectorAll('.react-flow__node')).map((n) =>
          n.getAttribute('data-id')
        )
        expect(domOrder.indexOf('node-down')).toBeLessThan(domOrder.indexOf('node-up'))
        act(() => wrapper('START').focus())
        expect(tabFrom(wrapper('START'))).toBe(false)
        expect(wrapper('node-up')).toHaveFocus()
        tabFrom(wrapper('node-up'))
        expect(wrapper('node-down')).toHaveFocus()
        tabFrom(wrapper('node-down'), true)
        expect(wrapper('node-up')).toHaveFocus()
        expect(useGraphStore.getState().selectedNodeIds).toEqual([])
        expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
      })

      it('TAB sur la dernière carte et MAJ+TAB sur la première : le focus sort du bloc des cartes', () => {
        renderWithNeighbours()
        pointerFocus(wrapper('node-down'))
        expect(tabFrom(wrapper('node-down'))).toBe(false)
        const active = window.document.activeElement as HTMLElement
        expect(active).not.toBe(window.document.body)
        expect(active.closest('.react-flow__nodes, .react-flow__edges, .react-flow__edgelabel-renderer')).toBeNull()
        expect(before.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        pointerFocus(wrapper('START'))
        tabFrom(wrapper('START'), true)
        expect(before).toHaveFocus()
      })

      it('TAB sur « + Réponse » d’une carte : la carte qui la suit dans le flux, la carte reste sélectionnée', () => {
        renderWithNeighbours()
        act(() => wrapper('START').focus())
        fireEvent.keyDown(wrapper('START'), { key: 'Enter' })
        const add = wrapper('START').querySelector('[data-testid="text-card-add-choice"]') as HTMLElement
        act(() => add.focus())
        expect(tabFrom(add)).toBe(false)
        expect(wrapper('node-up')).toHaveFocus()
        expect(useGraphStore.getState().selectedNodeIds).toEqual(['START'])
      })

      it('entrée au clavier : redirigée sur l’ouverture, puis sur la dernière carte focalisée ; un clic ne redirige pas', () => {
        renderWithNeighbours()
        keyboardFocus(before)
        keyboardFocus(wrapper('node-down'))
        expect(wrapper('START')).toHaveFocus()
        tabFrom(wrapper('START'))
        expect(wrapper('node-up')).toHaveFocus()
        keyboardFocus(after)
        // MAJ+TAB depuis l'élément qui suit le canvas : le TAB natif atteindrait une carte du DOM.
        keyboardFocus(wrapper('node-down'))
        expect(wrapper('node-up')).toHaveFocus()
        // Un clic garde la carte cliquée.
        fireEvent.mouseDown(after)
        act(() => after.focus())
        fireEvent.mouseDown(wrapper('node-down'))
        act(() => wrapper('node-down').focus())
        expect(wrapper('node-down')).toHaveFocus()
        expect(useGraphStore.getState().selectedNodeIds).toEqual([])
      })

      it('entrée en reculant sans carte focalisée ni sélectionnée : la dernière du flux ; sélectionnée : elle', () => {
        renderWithNeighbours()
        keyboardFocus(after)
        keyboardFocus(wrapper('START'))
        expect(wrapper('node-down')).toHaveFocus()
      })

      it('entrée sur la carte sélectionnée quand aucune n’a eu le focus', () => {
        useGraphStore.setState({ selectedNodeId: 'node-up', selectedNodeIds: ['node-up'] })
        renderWithNeighbours()
        keyboardFocus(before)
        keyboardFocus(wrapper('START'))
        expect(wrapper('node-up')).toHaveFocus()
      })

      it('entrée au clavier venue de nulle part (focus sur le document, `relatedTarget` nul) : redirigée en avançant', () => {
        renderWithNeighbours()
        pointerFocus(wrapper('node-up'))
        act(() => (window.document.activeElement as HTMLElement).blur())
        expect(window.document.activeElement).toBe(window.document.body)
        // Le TAB natif atteint une carte du DOM : elle est rendue à la dernière focalisée.
        keyboardFocus(wrapper('node-down'))
        expect(wrapper('node-up')).toHaveFocus()
      })

      it('carte d’entrée déjà focalisée mais en partie hors de la vue : amenée en vue, zoom inchangé', () => {
        renderWithNeighbours()
        const canvas = useGraphViewStore.getState().canvasElement as HTMLElement
        Object.defineProperty(canvas, 'clientWidth', { value: 1000, configurable: true })
        Object.defineProperty(canvas, 'clientHeight', { value: 800, configurable: true })
        act(() => flowStore.setState({ transform: [-100, 200, 0.8] }))
        const setCenter = vi.spyOn(instance, 'setCenter')
        keyboardFocus(before)
        keyboardFocus(wrapper('START'))
        expect(wrapper('START')).toHaveFocus()
        expect(setCenter).toHaveBeenCalledTimes(1)
        expect(setCenter.mock.calls[0][2]).toEqual({ zoom: 0.8, duration: 0 })
      })

      it('la dernière carte focalisée est oubliée au changement de document (les ids se répètent)', () => {
        useGraphStore.setState({ documentId: 'doc-1.json' })
        renderWithNeighbours()
        keyboardFocus(before)
        keyboardFocus(wrapper('START'))
        tabFrom(wrapper('START'))
        expect(wrapper('node-up')).toHaveFocus()
        keyboardFocus(after)
        act(() =>
          useGraphStore.setState({ documentId: 'doc-2.json', selectedNodeId: 'node-down', selectedNodeIds: ['node-down'] })
        )
        keyboardFocus(wrapper('START'))
        expect(wrapper('node-down')).toHaveFocus()
      })

      it('liens hors de l’ordre de TAB en scène ; hors scène, inchangés', () => {
        renderWithNeighbours()
        expect((captured as unknown as { edgesFocusable: boolean }).edgesFocusable).toBe(false)
        for (const edge of window.document.querySelectorAll('.react-flow__edge')) {
          expect(edge.getAttribute('tabindex')).toBeNull()
        }
      })
    })

    it('hors scène : les liens restent focalisables (React Flow par défaut)', () => {
      useUiLayoutStore.setState({ textCards: false })
      renderCanvas()
      expect((captured as unknown as { edgesFocusable: boolean }).edgesFocusable).toBe(true)
    })

    it('hors scène : « Nouveau nœud » du fond garde son comportement (rien de sélectionné)', () => {
      useUiLayoutStore.setState({ textCards: false })
      renderCanvas()
      const onPaneContextMenu = (captured as unknown as { onPaneContextMenu: (e: unknown) => void }).onPaneContextMenu
      act(() => onPaneContextMenu({ preventDefault: () => {}, clientX: 40, clientY: 40 }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Nouveau nœud' }))
      expect(useGraphStore.getState().selectedNodeIds).toEqual([])
      expect(useGraphViewStore.getState().nodeEditRequest).toBeNull()
    })
  })
})

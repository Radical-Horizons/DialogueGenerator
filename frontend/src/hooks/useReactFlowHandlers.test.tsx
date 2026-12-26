/**
 * Handlers du canvas : validation des liens et regroupement undo des suppressions.
 */
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NodeChange } from 'reactflow'

import { useGraphStore } from '../store/graphStore'
import { toastManager } from '../store/toastStore'
import { resolveReactFlowNodeIdUnderPointer } from '../utils/resolveReactFlowNodeIdUnderPointer'
import { documentToGraph } from '../utils/documentToGraph'
import { useReactFlowHandlers } from './useReactFlowHandlers'

vi.mock('../api/graph', () => ({
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

vi.mock('../utils/resolveReactFlowNodeIdUnderPointer', () => ({
  resolveReactFlowNodeIdUnderPointer: vi.fn(),
}))

function dialogue(id: string, choices: unknown[] = []) {
  return {
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, speaker: 'PNJ', line: id, choices },
  }
}

function renderHandlers() {
  const onChoiceDropOnPane = vi.fn()
  const hook = renderHook(() =>
    useReactFlowHandlers(
      { current: true },
      {
        getFlowPosition: () => ({ x: 10, y: 20 }),
        onChoiceDropOnPane,
        flowContainerRef: { current: document.createElement('div') },
      }
    )
  )
  return { ...hook, onChoiceDropOnPane }
}

function dragChoiceHandleFrom(
  handlers: ReturnType<typeof useReactFlowHandlers>,
  nodeId: string
): void {
  handlers.onConnectStart({} as React.MouseEvent, { nodeId, handleId: 'choice:c1', handleType: 'source' })
}

describe('useReactFlowHandlers', () => {
  beforeEach(() => {
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReset()
    useGraphStore.getState().resetGraph()
    useGraphStore.getState().addNode(dialogue('a', [{ text: 'Partir', choiceId: 'c1' }]))
    useGraphStore.getState().addNode(dialogue('b'))
    useGraphStore.getState().clearUndoHistory()
  })

  it('isValidConnection refuse un nœud relié à lui-même', () => {
    const { result } = renderHandlers()

    expect(
      result.current.isValidConnection({
        source: 'a',
        target: 'a',
        sourceHandle: 'failure',
        targetHandle: null,
      })
    ).toBe(false)
    expect(
      result.current.isValidConnection({
        source: 'a',
        target: 'b',
        sourceHandle: 'failure',
        targetHandle: null,
      })
    ).toBe(true)
  })

  it('un choix lâché sur son propre nœud n’ouvre pas le menu de création et ne relie rien', () => {
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue('a')
    const { result, onChoiceDropOnPane } = renderHandlers()

    dragChoiceHandleFrom(result.current, 'a')
    result.current.onConnectEnd(new MouseEvent('mouseup'))

    expect(onChoiceDropOnPane).not.toHaveBeenCalled()
    expect(useGraphStore.getState().edges).toHaveLength(0)
  })

  it('un choix lâché sur un autre nœud le relie', () => {
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue('b')
    const { result, onChoiceDropOnPane } = renderHandlers()

    dragChoiceHandleFrom(result.current, 'a')
    result.current.onConnectEnd(new MouseEvent('mouseup'))

    expect(onChoiceDropOnPane).not.toHaveBeenCalled()
    expect(useGraphStore.getState().edges.map((e) => e.target)).toEqual(['b'])
  })

  it('« SUITE → » (port sans id) tiré vers une autre carte remplace la suite : une seule arête, nextNode suivi', () => {
    useGraphStore.getState().addNode(dialogue('c'))
    const { result } = renderHandlers()
    act(() => result.current.onConnect({ source: 'b', target: 'a', sourceHandle: null, targetHandle: null }))
    act(() => result.current.onConnect({ source: 'b', target: 'c', sourceHandle: null, targetHandle: null }))

    const fromB = useGraphStore.getState().edges.filter((e) => e.source === 'b')
    expect(fromB.map((e) => e.target)).toEqual(['c'])
    expect(useGraphStore.getState().nodes.find((n) => n.id === 'b')?.data.nextNode).toBe('c')
  })

  it('« SUITE → » lâché sur le corps d’une carte la relie, comme un port de réponse', () => {
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue('a')
    const { result } = renderHandlers()
    act(() => {
      result.current.onConnectStart({} as React.MouseEvent, { nodeId: 'b', handleId: null, handleType: 'source' })
      result.current.onConnectEnd(new MouseEvent('mouseup'))
    })
    expect(useGraphStore.getState().nodes.find((n) => n.id === 'b')?.data.nextNode).toBe('a')
  })

  it('« SUITE → » lâché dans le vide ou fil tiré du port d’entrée : rien', () => {
    const { result, onChoiceDropOnPane } = renderHandlers()
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue(null)
    result.current.onConnectStart({} as React.MouseEvent, { nodeId: 'b', handleId: null, handleType: 'source' })
    result.current.onConnectEnd(new MouseEvent('mouseup'))
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue('a')
    result.current.onConnectStart({} as React.MouseEvent, { nodeId: 'b', handleId: null, handleType: 'target' })
    result.current.onConnectEnd(new MouseEvent('mouseup'))

    expect(onChoiceDropOnPane).not.toHaveBeenCalled()
    expect(useGraphStore.getState().edges).toEqual([])
  })

  it('un choix lâché dans le vide ouvre toujours le menu de création', () => {
    vi.mocked(resolveReactFlowNodeIdUnderPointer).mockReturnValue(null)
    const { result, onChoiceDropOnPane } = renderHandlers()

    dragChoiceHandleFrom(result.current, 'a')
    result.current.onConnectEnd(new MouseEvent('mouseup'))

    expect(onChoiceDropOnPane).toHaveBeenCalledWith(
      { x: 10, y: 20 },
      { sourceNodeId: 'a', sourceHandleId: 'choice:c1' }
    )
  })

  it('glisser une carte qui porte un renvoi : la carte et sa suite, sans la cible du renvoi', () => {
    const choice = (choiceId: string, targetNode: string) => ({ choiceId, text: choiceId, targetNode })
    const doc = {
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', line: 's', choices: [choice('s0', 'a'), choice('s1', 'c')] },
        // L'issue de test mène à `b`, l'autre réponse renvoie à l'ouverture.
        {
          id: 'a',
          line: 'a',
          choices: [{ choiceId: 'a0', text: 'T', test: 'Force:12', testSuccessNode: 'b' }, choice('a1', 'START')],
        },
        { id: 'b', line: 'b' },
        { id: 'c', line: 'c' },
      ],
    }
    useGraphStore.setState({ ...documentToGraph(doc, undefined), layout: { nodes: {} } })
    const before = new Map(useGraphStore.getState().nodes.map((n) => [n.id, n.position]))
    const { result } = renderHandlers()
    const dragged = useGraphStore.getState().nodes.find((n) => n.id === 'a')!
    const event = {} as React.MouseEvent

    act(() => result.current.onNodeDragStart(event, dragged))
    act(() =>
      result.current.onNodeDragStop(event, {
        ...dragged,
        position: { x: dragged.position.x + 100, y: dragged.position.y + 40 },
      })
    )

    const after = useGraphStore.getState().nodes.filter((n) => n.type === 'dialogueNode')
    expect(after.filter((n) => n.position.x !== before.get(n.id)!.x).map((n) => n.id)).toEqual(['a', 'b'])
  })

  it('supprimer plusieurs nœuds d’un coup ne pousse qu’un snapshot', () => {
    const { result } = renderHandlers()
    const changes: NodeChange[] = [
      { type: 'remove', id: 'a' },
      { type: 'remove', id: 'b' },
    ]

    act(() => result.current.onNodesChange(changes))

    expect(useGraphStore.getState().nodes).toHaveLength(0)
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
  })

  it('Retour arrière (story 20.18 lot C) : la réplique part sans question, toast « Annuler »', () => {
    toastManager.clear()
    useGraphStore.setState({
      edges: [{ id: 'e-ab', source: 'a', target: 'b', sourceHandle: 'choice:c1' }],
    })
    const { result } = renderHandlers()

    act(() => result.current.onNodesChange([{ type: 'remove', id: 'b' }]))

    expect(useGraphStore.getState().nodes.map((n) => n.id)).toEqual(['a'])
    expect(useGraphStore.getState().edges).toEqual([])
    expect(toastManager.getToasts().at(-1)?.message).toBe('Réplique supprimée')
  })
})

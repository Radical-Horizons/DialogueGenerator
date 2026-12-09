/**
 * Stories 20.2 et 20.7 : en scène, le canvas dessine les cartes de texte, pose le palier à
 * `onMoveEnd` et ne glisse une carte que par son en-tête.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest'
import React from 'react'
import { act, render } from '@testing-library/react'
import {
  ReactFlowProvider,
  useReactFlow,
  useStoreApi,
  type Edge,
  type Node,
  type ReactFlowInstance,
  type Viewport,
} from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { DialogueNode } from '../components/graph/nodes'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { documentToGraph } from '../utils/documentToGraph'
import { revealTallCardViewportY, TEXT_CARD_DRAG_HANDLE_CLASS } from '../utils/textCardLayout'

interface CapturedProps {
  nodes: Node[]
  edges: Edge[]
  nodeTypes: Record<string, unknown>
  onMove: (event: unknown, viewport: Viewport) => void
  onMoveEnd?: (event: unknown, viewport: Viewport) => void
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

  it('en scène : cartes de texte glissées par l’en-tête, nœuds de test gardés, liens sans étiquette', () => {
    renderCanvas()
    expect(captured.nodeTypes.dialogueNode).toBe(TextCardNode)
    const testNodeId = 'test-node-START-choice-0'
    expect(captured.nodes.map((n) => n.id).sort()).toEqual(['START', 'node-a', testNodeId].sort())
    const card = captured.nodes.find((n) => n.id === 'START')
    expect(card?.dragHandle).toBe(`.${TEXT_CARD_DRAG_HANDLE_CLASS}`)
    expect(captured.nodes.find((n) => n.id === testNodeId)?.dragHandle).toBeUndefined()
    expect(captured.edges.map((e) => [e.source, e.sourceHandle, e.target])).toContainEqual([
      'START',
      'choice:c0',
      testNodeId,
    ])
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
    expect(byId('START').style?.border).toBe('3px solid orange')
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
})

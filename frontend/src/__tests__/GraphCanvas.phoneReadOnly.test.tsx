/**
 * Story 20.18 lot A (README § 12) : au téléphone (< 768 px), le graphe d'une scène se lit et ne
 * s'écrit pas — cartes comme pour un invité, ni glisser, ni lien, ni Suppr, ni menu d'édition.
 * Repassé à 768 px ou plus, il redevient éditable sans rechargement.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest'
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ReactFlowProvider } from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useAuthStore } from '../store/authStore'
import { documentToGraph } from '../utils/documentToGraph'
import { mockViewportWidth, type ViewportMock } from '../test/mockViewportWidth'

interface CapturedProps {
  nodesDraggable: boolean
  nodesConnectable: boolean
  selectionOnDrag: boolean
  deleteKeyCode: string | null | undefined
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
  nodes: [{ id: 'START', speaker: 'Grish', line: 'Bonjour', choices: [{ choiceId: 'c0', text: 'Réparez.' }] }],
}

const renderCanvas = () =>
  render(
    <ReactFlowProvider>
      <GraphCanvas />
    </ReactFlowProvider>,
  )

describe('GraphCanvas en lecture : téléphone (story 20.18 lot A), invité', () => {
  let viewport: ViewportMock

  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    }
  })

  beforeEach(() => {
    viewport = mockViewportWidth(375)
    useAuthStore.setState({
      user: { id: 'w', username: 'marc', role: 'writer', is_active: true },
      isAuthenticated: true,
    } as never)
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ ...documentToGraph(document, undefined), canEditDocument: true })
    useGraphStore.getState().setSelectedNode('START')
    useGraphViewStore.setState({ zoomTier: 'write' })
  })

  afterEach(() => {
    viewport.restore()
    useGraphViewStore.getState().closeContextMenu()
    useAuthStore.setState({ user: null, isAuthenticated: false } as never)
  })

  it('cartes en lecture : ni glisser, ni lien, ni Suppr, ni champ, ni « + Réponse », ni menu', () => {
    const { container } = renderCanvas()
    expect(captured.nodesDraggable).toBe(false)
    expect(captured.nodesConnectable).toBe(false)
    expect(captured.selectionOnDrag).toBe(false)
    expect(captured.deleteKeyCode).toBeNull()

    expect(screen.getByText('Bonjour')).toBeInTheDocument()
    expect(screen.queryByTestId('text-card-add-choice')).toBeNull()
    expect(screen.queryByTestId('text-card-remove-choice')).toBeNull()
    expect(screen.queryByTestId('text-card-grip')).toBeNull()
    fireEvent.click(screen.getByText('Bonjour'))
    expect(screen.queryByRole('textbox')).toBeNull()

    const card = container.querySelector('[data-testid="rf__node-START"]') as HTMLElement
    fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.contextMenu(container.querySelector('.react-flow__pane') as HTMLElement, { clientX: 300, clientY: 300 })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('invité sur un grand écran : même lecture, ni glisser, ni Suppr, ni menu', () => {
    viewport.setWidth(1440)
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    const { container } = renderCanvas()
    expect(captured.nodesDraggable).toBe(false)
    expect(captured.nodesConnectable).toBe(false)
    expect(captured.selectionOnDrag).toBe(false)
    // Supprimer de la mémoire une réplique que rien n'enregistre la ferait disparaître sous ses yeux.
    expect(captured.deleteKeyCode).toBeNull()
    const card = container.querySelector('[data-testid="rf__node-START"]') as HTMLElement
    fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('repassé à 900 px : glisser, lien, Suppr, « + Réponse » et menu reviennent, sans rechargement', () => {
    const { container } = renderCanvas()
    expect(captured.nodesDraggable).toBe(false)
    act(() => viewport.setWidth(900))
    expect(captured.nodesDraggable).toBe(true)
    expect(captured.nodesConnectable).toBe(true)
    expect(captured.deleteKeyCode).toBeUndefined()
    expect(screen.getByTestId('text-card-add-choice')).toBeInTheDocument()
    expect(screen.getByTestId('text-card-grip')).toBeInTheDocument()
    const card = container.querySelector('[data-testid="rf__node-START"]') as HTMLElement
    fireEvent.contextMenu(card.querySelector('article') ?? card, { clientX: 20, clientY: 20 })
    expect(screen.getByRole('menu')).toBeInTheDocument()
  })
})

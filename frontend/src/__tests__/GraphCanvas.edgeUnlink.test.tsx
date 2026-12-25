/**
 * Cartes de la scène : un clic sur un fil le sélectionne, Suppr ou Retour arrière le délie par
 * l'action du menu de la réponse, avec le toast « Annuler ». Supprimer une carte n'ouvre jamais la
 * question sur ses liens.
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterEach } from 'vitest'
import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ReactFlowProvider, type Edge } from 'reactflow'
import { GraphCanvas } from '../components/graph/GraphCanvas'
import { toastManager } from '../components/shared/Toast'
import { redesignAccent, redesignOutcome } from '../theme/redesignTokens'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { documentToGraph } from '../utils/documentToGraph'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { mockViewportWidth } from '../test/mockViewportWidth'

interface CapturedProps {
  edges: Edge[]
  onEdgeClick?: (event: React.MouseEvent, edge: Edge) => void
  onEdgesChange: (changes: Array<{ type: string; id: string }>) => void
  onNodesChange: (changes: Array<{ type: string; id: string }>) => void
  onPaneClick: () => void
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

const doc = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      speaker: 'Grish',
      line: 'Bonjour',
      choices: [
        { choiceId: 'c0', text: 'Tester', test: 'Raison:12', testSuccessNode: 'a', testFailureNode: 'b' },
        { choiceId: 'c1', text: 'Partir', targetNode: 'b' },
      ],
    },
    { id: 'a', title: 'Réussi', line: 'Bien.', nextNode: 'b' },
    { id: 'b', title: 'Raté', line: 'Non.' },
  ],
}

const state = () => useGraphStore.getState()
const docNode = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown> & { id: string }> }).nodes.find((n) => n.id === id)!
const docChoice = (index: number) => (docNode('START').choices as Array<Record<string, unknown>>)[index]
const wire = (source: string, sourceHandle?: string) =>
  captured.edges.find((edge) => edge.source === source && (edge.sourceHandle ?? undefined) === sourceHandle)!
const click = (edge: Edge) => act(() => captured.onEdgeClick?.({} as React.MouseEvent, edge))
const press = (key: string, target: Element = document.body) => fireEvent.keyDown(target, { key })
const lastToast = () => toastManager.getToasts().at(-1)

function renderCanvas(hidden = false) {
  return render(
    <ReactFlowProvider>
      <GraphCanvas hidden={hidden} />
    </ReactFlowProvider>,
  )
}

describe('GraphCanvas — délier un fil des cartes', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class {
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
    }
  })

  beforeEach(() => {
    toastManager.clear()
    useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true }, isAuthenticated: true } as never)
    const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
    state().resetGraph()
    useGraphStore.setState({
      ...documentToGraph(doc, layout as never),
      document: doc,
      layout,
      canEditDocument: true,
      undoStack: [],
      redoStack: [],
    })
    useGraphViewStore.setState({ zoomTier: 'write' })
    useUiLayoutStore.setState({ textCards: true })
  })

  afterEach(() => {
    useUiLayoutStore.setState({ textCards: false })
    useAuthStore.setState({ user: null, isAuthenticated: false } as never)
  })

  it('un clic sélectionne le fil : trait épais à l’accent, la carte sélectionnée ne l’est plus', () => {
    renderCanvas()
    act(() => state().setSelectedNode('START'))
    const before = wire('START', 'choice:c1')
    click(before)
    expect(state().selectedNodeId).toBeNull()
    const after = wire('START', 'choice:c1')
    expect(after.style?.stroke).toBe(redesignAccent.base)
    expect(Number(after.style?.strokeWidth)).toBeGreaterThan(Number(before.style?.strokeWidth))
    // La couleur d'une issue dit son résultat : elle la garde.
    click(wire('START', 'choice:c0:success'))
    expect(wire('START', 'choice:c0:success').style?.stroke).toBe(redesignOutcome.success)
    expect(wire('START', 'choice:c1').style?.strokeWidth).toBe(before.style?.strokeWidth)
  })

  it.each(['Delete', 'Backspace'])('%s délie la réponse : même état que le menu, toast « Annuler »', (key) => {
    renderCanvas()
    click(wire('START', 'choice:c1'))
    press(key)
    expect(docChoice(1)).toEqual({ choiceId: 'c1', text: 'Partir', targetNode: 'END' })
    expect(wire('START', 'choice:c1')).toBeUndefined()
    expect(docNode('b')).toMatchObject({ line: 'Non.' })
    expect(state().undoStack).toHaveLength(1)
    expect(lastToast()?.message).toBe('Réponse déliée')
    // Rien d'autre n'est sélectionné : une seconde frappe ne retire rien.
    press(key)
    expect(state().undoStack).toHaveLength(1)
    act(() => lastToast()!.actions![0].action())
    expect(docChoice(1).targetNode).toBe('b')
    expect(wire('START', 'choice:c1')).toBeDefined()
  })

  it('le fil d’une issue délie cette issue, celui de la suite délie la suite', () => {
    renderCanvas()
    click(wire('START', 'choice:c0:success'))
    press('Delete')
    expect(docChoice(0)).not.toHaveProperty('testSuccessNode')
    expect(docChoice(0)).toMatchObject({ test: 'Raison:12', testFailureNode: 'b' })
    expect(lastToast()?.message).toBe('Issue déliée')
    click(wire('a'))
    press('Backspace')
    expect(docNode('a')).not.toHaveProperty('nextNode')
    expect(lastToast()?.message).toBe('Suite déliée')
    expect(state().undoStack).toHaveLength(2)
  })

  it('clic sur le fond, ÉCHAP ou carte sélectionnée : le fil n’est plus sélectionné', () => {
    renderCanvas()
    const release = [
      () => act(() => captured.onPaneClick()),
      () => press('Escape'),
      () => act(() => state().setSelectedNode('b')),
    ]
    for (const letGo of release) {
      act(() => state().clearSelection())
      click(wire('START', 'choice:c1'))
      letGo()
      expect(Number(wire('START', 'choice:c1').style?.strokeWidth)).toBeLessThan(2)
      act(() => state().clearSelection())
      press('Delete')
      expect(docChoice(1).targetNode).toBe('b')
    }
  })

  it('dans un champ de texte, Suppr et Retour arrière restent au texte', () => {
    renderCanvas()
    click(wire('START', 'choice:c1'))
    const field = document.createElement('textarea')
    document.body.append(field)
    press('Delete', field)
    press('Backspace', field)
    field.remove()
    expect(docChoice(1).targetNode).toBe('b')
  })

  it('supprimer une carte : ses liens partent avec elle, sans question', () => {
    renderCanvas()
    // Ordre de React Flow 11 : les liens d'abord, puis la carte.
    act(() => captured.onEdgesChange([{ type: 'remove', id: wire('START', 'choice:c1').id }]))
    expect(screen.queryByText('Supprimer cette connexion ?')).toBeNull()
    expect(docChoice(1).targetNode).toBe('b')
    act(() => captured.onNodesChange([{ type: 'remove', id: 'b' }]))
    expect(screen.queryByText(/Supprimer cette connexion/)).toBeNull()
    expect(state().nodes.some((n) => n.id === 'b')).toBe(false)
    expect(lastToast()?.message).toBe('Réplique supprimée')
  })

  it('invité, lecture seule, téléphone, canvas masqué : un fil ne se délie pas', () => {
    const tryToUnlink = (hidden = false) => {
      const { unmount } = renderCanvas(hidden)
      click(wire('START', 'choice:c1'))
      expect(Number(wire('START', 'choice:c1').style?.strokeWidth)).toBeLessThan(2)
      press('Delete')
      press('Backspace')
      expect(docChoice(1).targetNode).toBe('b')
      unmount()
    }
    useGraphStore.setState({ canEditDocument: false })
    tryToUnlink()
    useGraphStore.setState({ canEditDocument: true })
    tryToUnlink(true)
    const viewport = mockViewportWidth(375)
    tryToUnlink()
    viewport.restore()
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true }, isAuthenticated: true } as never)
    tryToUnlink()
  })
})

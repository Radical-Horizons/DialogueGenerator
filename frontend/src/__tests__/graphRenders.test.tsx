/**
 * Ce qu'une frappe redessine dans le graphe. `GraphEditor` reste monté derrière le Script et
 * Jouer : chaque écriture du store qui ne le concerne pas doit le laisser immobile. On compte des
 * rendus, jamais une durée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useBatchOperations } from '../hooks/useBatchOperations'
import { useReactFlowHandlers } from '../hooks/useReactFlowHandlers'
import { useGraphStore } from '../store/graphStore'

vi.mock('../api/graph', () => ({ validateGraph: vi.fn() }))

const reply = (id: string, line: string): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker: 'PNJ', line, choices: [] },
})

/** Une frappe puis son enregistrement : le texte, `markDirty`, `isSaving`, l'acquittement. */
function typeAndSave(line: string): void {
  act(() => {
    const node = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode(node.id, { data: { ...node.data, line } })
  })
  act(() => useGraphStore.setState({ isSaving: true }))
  act(() => useGraphStore.setState({ isSaving: false, hasUnsavedChanges: false, lastSavedAt: Date.now() }))
}

function countHookRenders(useHook: () => unknown): { count: () => number } {
  let renders = 0
  renderHook(() => {
    renders += 1
    return useHook()
  })
  return { count: () => renders }
}

beforeEach(() => {
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes: [reply('START', 'Bonjour'), reply('n2', 'Bien')],
    edges: [{ id: 'e1', source: 'START', target: 'n2' }],
    documentId: 'forge',
    dialogueMetadata: { title: 'Forge', filename: 'forge.json', node_count: 2, edge_count: 1 },
  })
})

afterEach(() => {
  cleanup()
  useGraphStore.getState().resetGraph()
})

describe('une frappe et son enregistrement ne redessinent pas', () => {
  it('le canvas par ses gestes (`useReactFlowHandlers`)', () => {
    const renders = countHookRenders(() => useReactFlowHandlers({ current: true }))
    typeAndSave('Bonsoir')
    expect(renders.count()).toBe(1)
  })

  it('les gestes de la sélection multiple (`useBatchOperations`)', () => {
    const toast = vi.fn()
    const renders = countHookRenders(() => useBatchOperations(toast))
    typeAndSave('Bonsoir')
    expect(renders.count()).toBe(1)
  })
})

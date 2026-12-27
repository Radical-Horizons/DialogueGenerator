/**
 * Ce qu'une frappe redessine dans le graphe. `GraphEditor` reste monté derrière le Script et
 * Jouer : chaque écriture du store qui ne le concerne pas doit le laisser immobile. On compte des
 * rendus, jamais une durée.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Profiler, type ReactElement } from 'react'
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { ReactFlowProvider, type Node } from 'reactflow'
import { useAuthStore } from '../store/authStore'
import { GraphEditor } from '../components/graph/GraphEditor'
import { GraphValidationPanel } from '../components/graph/GraphValidationPanel'
import { NodeContextMenu } from '../components/graph/NodeContextMenu'
import { useBatchOperations } from '../hooks/useBatchOperations'
import { useGraphToolbar } from '../hooks/useGraphToolbar'
import { useReactFlowHandlers } from '../hooks/useReactFlowHandlers'
import { useOpeningNodeId } from '../hooks/useSceneReplyEstimate'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'

const { editorRenders, headerRenders } = vi.hoisted(() => ({ editorRenders: vi.fn(), headerRenders: vi.fn() }))

vi.mock('../api/graph', () => ({ validateGraph: vi.fn() }))
vi.mock('../api/editJournal', () => ({ getEditJournal: vi.fn(() => new Promise(() => {})) }))
// Le canvas a ses propres abonnements. Le fil du graphe se rend une fois par rendu de l'éditeur, le menu
// de sélection une fois par rendu de l'en-tête : ni l'un ni l'autre n'est mémorisé.
vi.mock('../components/graph/GraphCanvas', () => ({ GraphCanvas: () => null }))
vi.mock('../components/graph/GraphContextBreadcrumb', () => ({
  GraphContextBreadcrumb: () => {
    editorRenders()
    return null
  },
}))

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

/** Rendus de l'élément, enfants compris. */
function countRenders(element: ReactElement): { count: () => number } {
  let renders = 0
  render(
    <Profiler id="graphe" onRender={() => { renders += 1 }}>
      {element}
    </Profiler>,
  )
  return { count: () => renders }
}

const showGraphView = () => {}
const queryClient = new QueryClient()

/** L'éditeur dans une enveloppe qu'on peut redessiner, comme `SceneShell` à chaque frappe. */
const editorInShell = () => (
  <QueryClientProvider client={queryClient}>
    <MemoryRouter>
      <GraphEditor sceneView="script" onShowGraphView={showGraphView} />
    </MemoryRouter>
  </QueryClientProvider>
)

vi.mock('../components/graph/BatchOperationsMenu', () => ({
  BatchOperationsMenu: () => {
    headerRenders()
    return null
  },
}))

beforeEach(() => {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
  editorRenders.mockClear()
  headerRenders.mockClear()
  useGraphStore.getState().resetGraph()
  openScene({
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

  it('la barre d’outils du graphe (`useGraphToolbar`)', () => {
    const toast = vi.fn()
    const renders = countHookRenders(() => useGraphToolbar(toast, 'forge.json', false, true, 'LR'))
    typeAndSave('Bonsoir')
    expect(renders.count()).toBe(1)
  })

  it('le panneau de validation ouvert', () => {
    const warnings = [{ type: 'orphan_node', node_id: 'n2', message: 'Orphelin', severity: 'warning' as const }]
    const renders = countRenders(<GraphValidationPanel validationErrors={warnings} onClose={() => {}} />)
    const mounted = renders.count()
    typeAndSave('Bonsoir')
    expect(renders.count()).toBe(mounted)
  })

  it('le menu d’une carte ouvert', () => {
    const renders = countRenders(
      <ReactFlowProvider>
        <NodeContextMenu id="n2" top={0} left={0} onClose={() => {}} />
      </ReactFlowProvider>,
    )
    const mounted = renders.count()
    typeAndSave('Bonsoir')
    expect(renders.count()).toBe(mounted)
  })

  it('l’éditeur masqué derrière le Script, même quand son enveloppe se redessine', () => {
    const { rerender } = render(editorInShell())
    const mounted = editorRenders.mock.calls.length
    expect(mounted).toBeGreaterThan(0)
    typeAndSave('Bonsoir')
    rerender(editorInShell())
    expect(editorRenders).toHaveBeenCalledTimes(mounted)
  })

  it('l’en-tête de l’éditeur, une fois « Annuler » allumé par la première frappe', () => {
    render(editorInShell())
    typeAndSave('Bonsoir')
    const mounted = headerRenders.mock.calls.length
    expect(mounted).toBeGreaterThan(0)
    typeAndSave('Bonsoir à toi')
    expect(headerRenders).toHaveBeenCalledTimes(mounted)
  })
})

describe('ouverture de la scène (`useOpeningNodeId`)', () => {
  it('une frappe ne la redessine pas, un nouveau début la met à jour', () => {
    openScene({ nodes: [reply('a', 'Bonjour'), reply('b', 'Bien')], edges: [{ id: 'e1', source: 'a', target: 'b' }] })
    const renders = vi.fn()
    const { result } = renderHook(() => {
      renders()
      return useOpeningNodeId()
    })
    act(() => useGraphStore.getState().updateNode('a', { data: { line: 'Bonsoir' } }))
    expect(renders).toHaveBeenCalledTimes(1)
    expect(result.current).toBe('a')

    act(() => useGraphStore.setState((state) => ({ nodes: [reply('START', 'Bonsoir'), ...state.nodes] })))
    expect(result.current).toBe('START')
  })

  it('un enregistrement ne relit aucun nœud', () => {
    const typeReads = vi.fn(() => 'dialogueNode')
    const watched = Object.defineProperty(reply('a', 'Bonjour'), 'type', { get: typeReads, enumerable: true })
    openScene({ nodes: [watched], edges: [] })
    renderHook(() => useOpeningNodeId())
    typeReads.mockClear()
    act(() => useGraphStore.setState({ isSaving: true }))
    act(() => useGraphStore.setState({ isSaving: false, lastSavedAt: 1 }))
    expect(typeReads).not.toHaveBeenCalled()
  })
})

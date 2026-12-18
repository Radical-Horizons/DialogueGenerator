/**
 * Story 20.19 (lot A, point repris au lot B) : une saisie faite pendant le chargement d'un catalogue
 * lent puis abandonnée par ÉCHAP n'est jamais écrite à l'arrivée du catalogue. L'abandon referme le
 * popover, qui emporte son brouillon : la valeur du store reste.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { TextCardCanvasHiddenContext } from '../components/graph/nodes/textCardCanvasContext'
import { flagCatalogResource } from '../hooks/useFlagCatalog'

const pendingFlags = vi.hoisted(() => {
  let resolve: (value: unknown) => void = () => {}
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve: (value: unknown) => resolve(value) }
})

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))
vi.mock('../api/flags', () => ({ listFlags: vi.fn(() => pendingFlags.promise) }))
vi.mock('../api/context', () => ({ listCommunities: vi.fn().mockResolvedValue({ communities: [], total: 0 }) }))
vi.mock('../api/skillCheckCatalog', () => ({
  getSkillCheckCatalog: vi.fn().mockResolvedValue({ attributes: [], skills: [] }),
}))
vi.mock('../api/gddContextStale', () => ({
  postGddContentFingerprint: vi.fn().mockResolvedValue({ fingerprint: 'v1:courant' }),
}))
vi.mock('reactflow', async (importOriginal) => {
  const mod = await importOriginal<typeof import('reactflow')>()
  return {
    ...mod,
    Handle: ({ id, type, children, style }: { id?: string; type: string; children?: ReactNode; style?: CSSProperties }) => (
      <i data-testid="handle" data-handle-type={type} data-handle-id={id ?? ''} style={style}>
        {children}
      </i>
    ),
  }
})

function StoreCard() {
  const data = useGraphStore((st) => st.nodes.find((n) => n.id === 'START')?.data)
  const props = { id: 'START', data, selected: true } as unknown as ComponentProps<typeof TextCardNode>
  return <TextCardNode {...props} />
}

const storeData = () => useGraphStore.getState().nodes.find((n) => n.id === 'START')!.data as Record<string, unknown>

describe('Catalogue lent et ÉCHAP (story 20.19)', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      canEditDocument: true,
      nodes: [
        {
          id: 'START',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'START', speaker: 'Grish', line: 'Bonjour', consequences: { flag: 'A' }, choices: [] },
        },
      ],
      selectedNodeId: 'START',
      selectedNodeIds: ['START'],
      undoStack: [],
    })
    useGraphViewStore.setState({ zoomTier: 'write', sceneLens: 'technique', mechanicsPopover: null })
    useUiLayoutStore.setState({ inspectorTab: 'node' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('flag tapé pendant le chargement puis ÉCHAP : rien d’écrit quand le catalogue arrive', async () => {
    render(
      <ReactFlowProvider>
        <TextCardCanvasHiddenContext.Provider value={false}>
          <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
            <StoreCard />
          </div>
        </TextCardCanvasHiddenContext.Provider>
      </ReactFlowProvider>,
    )
    expect(flagCatalogResource.getSnapshot().status).toBe('loading')
    fireEvent.click(screen.getByRole('button', { name: /^POSE : / }))
    const field = screen.getByRole('combobox', { name: 'Flag posé' })
    fireEvent.change(field, { target: { value: 'met_grish' } })
    expect(storeData().consequences).toEqual({ flag: 'A' })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Mécaniques de la réplique' })).toBeNull()

    await act(async () => {
      pendingFlags.resolve({ flags: [{ id: 'MET_GRISH', type: 'bool', category: 'Event', label: 'Met Grish' }], total: 1 })
      await pendingFlags.promise
    })
    expect(flagCatalogResource.getSnapshot().status).toBe('ready')
    expect(storeData().consequences).toEqual({ flag: 'A' })
    expect(useGraphStore.getState().undoStack).toHaveLength(0)
  })
})

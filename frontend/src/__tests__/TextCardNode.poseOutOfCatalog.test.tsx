/**
 * Story 20.19 (lot A, point repris au lot B) : le flag POSE d'une réplique hors catalogue est
 * signalé comme les puces de trait et de test — filet d'avertissement, `data-out-of-catalog`,
 * titre « hors catalogue des flags » — sans changer son libellé ni être réécrit. Un flag déclaré
 * par le dialogue (`dialogueFlags`) compte comme connu.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { ReactFlowProvider } from 'reactflow'
import { TextCardNode } from '../components/graph/nodes/TextCardNode'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useAuthStore } from '../store/authStore'
import { TextCardCanvasHiddenContext } from '../components/graph/nodes/textCardCanvasContext'
import { flagCatalogResource } from '../hooks/useFlagCatalog'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))
vi.mock('../api/flags', () => ({
  listFlags: vi.fn().mockResolvedValue({
    flags: [{ id: 'MET_GRISH', type: 'bool', category: 'Event', label: 'Met Grish' }],
    total: 1,
  }),
}))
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

const renderCard = () =>
  render(
    <ReactFlowProvider>
      <TextCardCanvasHiddenContext.Provider value={false}>
        <div className="react-flow__node dg-text-card" tabIndex={0} data-id="START">
          <StoreCard />
        </div>
      </TextCardCanvasHiddenContext.Provider>
    </ReactFlowProvider>,
  )

const withFlag = (flag: string) =>
  useGraphStore.setState({
    nodes: [
      {
        id: 'START',
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: { id: 'START', speaker: 'Grish', line: 'Bonjour', consequences: { flag }, choices: [] },
      },
    ],
    selectedNodeId: 'START',
    selectedNodeIds: ['START'],
  })

const pose = () => screen.getByRole('button', { name: /^POSE : / })

describe('Pied technique — POSE hors catalogue (story 20.19)', () => {
  beforeAll(async () => {
    await flagCatalogResource.ensureLoaded()
  })
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ canEditDocument: true, dialogueFlagBindings: [] })
    useGraphViewStore.setState({ zoomTier: 'write', sceneLens: 'technique', mechanicsPopover: null })
    useUiLayoutStore.setState({ inspectorTab: 'node' })
    useAuthStore.setState({ user: { id: '1', username: 'admin', role: 'admin' } as never })
  })

  it('flag inconnu : marqué, libellé inchangé, valeur du store intacte', () => {
    withFlag('DETTE_REGLEE')
    renderCard()
    expect(pose()).toHaveAttribute('data-out-of-catalog', 'true')
    expect(pose()).toHaveTextContent(/^DETTE_REGLEE$/)
    expect(pose()).toHaveAccessibleName('POSE : DETTE_REGLEE — hors catalogue des flags')
    expect(pose().style.border).toContain('dashed')
    expect(useGraphStore.getState().nodes[0].data.consequences).toEqual({ flag: 'DETTE_REGLEE' })
  })

  it('flag du catalogue : rien de marqué', () => {
    withFlag('MET_GRISH')
    renderCard()
    expect(pose()).not.toHaveAttribute('data-out-of-catalog')
    expect(pose()).toHaveAccessibleName('POSE : MET_GRISH')
  })

  it('flag déclaré par le dialogue : connu', () => {
    withFlag('DETTE_REGLEE')
    useGraphStore.setState({ dialogueFlagBindings: [{ flagId: 'DETTE_REGLEE', type: 'bool', initialValue: false }] })
    renderCard()
    expect(pose()).not.toHaveAttribute('data-out-of-catalog')
  })
})

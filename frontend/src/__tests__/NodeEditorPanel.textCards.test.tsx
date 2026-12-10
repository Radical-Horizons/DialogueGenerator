/**
 * Story 20.7 : en scène, « Nœud vide » d'une réponse pose la carte dans la direction enregistrée
 * (`nodesLRDirection`) : à droite du parent en `LR`, dessous en `TB`, à la place de sa réponse.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act, screen, fireEvent } from '@testing-library/react'
import type { Node } from 'reactflow'
import { ReactFlowProvider } from 'reactflow'
import { NodeEditorPanel } from '../components/graph/NodeEditorPanel'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { useContextStore } from '../store/contextStore'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { estimateTextCardHeight, TEXT_CARD_WIDTH } from '../utils/textCardLayout'

vi.mock('../store/contextStore', () => ({
  useContextStore: vi.fn(),
}))

vi.mock('../api/config', () => ({
  listLLMModels: vi.fn().mockResolvedValue({ models: [] }),
}))

vi.mock('../components/shared', () => ({
  useToast: () => vi.fn(),
}))

vi.mock('../hooks/useEstimation', () => ({
  useEstimation: () => ({
    result: null, state: 'idle', error: null,
    runEstimate: vi.fn(), budgetExceeded: false, budgetWarning90: false,
  }),
}))

const parent: Node = {
  id: 'n1',
  type: 'dialogueNode',
  position: { x: 100, y: 200 },
  data: {
    id: 'n1',
    title: '',
    speaker: 'PNJ',
    line: 'Bonjour',
    choices: [{ text: 'Rester' }, { text: 'Partir' }],
    nextNode: '',
  },
}

const waitDebounce = () => act(() => new Promise((r) => setTimeout(r, 200)))

async function createEmptyForSecondChoice(direction?: 'LR' | 'TB') {
  useGraphStore.setState({
    nodes: [parent],
    edges: [],
    selectedNodeId: 'n1',
    layout: toTextCardsWorkingLayout({
      nodes: {},
      nodesLR: { n1: parent.position },
      ...(direction && { nodesLRDirection: direction }),
    }),
  })
  render(
    <ReactFlowProvider>
      <NodeEditorPanel />
    </ReactFlowProvider>
  )
  await waitDebounce()
  fireEvent.click(screen.getAllByRole('button', { name: 'Nœud vide' })[1])
  await waitDebounce()
  const { nodes, edges } = useGraphStore.getState()
  const created = nodes.find((n) => n.id !== 'n1') as Node
  expect(edges.some((e) => e.source === 'n1' && e.target === created.id)).toBe(true)
  return created.position
}

describe('NodeEditorPanel — nœud vide d’une réponse en scène', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    vi.mocked(useContextStore).mockReturnValue({ selections: {} } as ReturnType<typeof useContextStore>)
  })

  it('direction absente = LR : à droite du parent, sous le centre (seconde réponse)', async () => {
    const position = await createEmptyForSecondChoice()
    expect(position.x).toBeGreaterThan(parent.position.x + TEXT_CARD_WIDTH)
    expect(position.y).toBeGreaterThan(parent.position.y)
  })

  it('direction TB : sous le parent, à droite de son centre (seconde réponse)', async () => {
    const position = await createEmptyForSecondChoice('TB')
    expect(position.y).toBeGreaterThan(parent.position.y + estimateTextCardHeight(parent))
    expect(position.x).toBeGreaterThan(parent.position.x)
  })

  it('en scène : la carte créée seule sélectionnée, curseur demandé dans sa réplique (story 18.9)', async () => {
    useUiLayoutStore.setState({ textCards: true })
    useGraphViewStore.getState().clearNodeEditRequest()
    try {
      await createEmptyForSecondChoice()
      const created = useGraphStore.getState().nodes.find((n) => n.id !== 'n1') as Node
      expect(useGraphStore.getState().selectedNodeIds).toEqual([created.id])
      expect(useGraphViewStore.getState().nodeEditRequest).toBe(created.id)
    } finally {
      useUiLayoutStore.setState({ textCards: false })
      useGraphViewStore.getState().clearNodeEditRequest()
    }
  })
})

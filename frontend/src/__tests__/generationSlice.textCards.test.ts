/**
 * Story 20.7 : une génération depuis une carte de la scène pose ses cartes dans la direction
 * enregistrée sous `nodesLRDirection` (`LR` : à droite du parent ; `TB` : dessous), et une
 * redisposition de plusieurs cartes passe par la disposition des cartes dans cette direction.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import * as graphAPI from '../api/graph'
import { calculateDagreLayout } from '../utils/dagreLayout'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { estimateTextCardHeight, TEXT_CARD_WIDTH } from '../utils/textCardLayout'

vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  regenerateNode: vi.fn(),
  detectContextDropping: vi.fn(),
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

vi.mock('../utils/dagreLayout', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/dagreLayout')>()
  return { ...actual, calculateDagreLayout: vi.fn(actual.calculateDagreLayout) }
})

const parent: Node = {
  id: 'parent-1',
  type: 'dialogueNode',
  position: { x: 100, y: 200 },
  data: {
    id: 'parent-1',
    speaker: 'PNJ',
    line: 'Parent',
    choices: [
      { choiceId: 'c0', text: 'Choix 1' },
      { choiceId: 'c1', text: 'Choix 2' },
    ],
  },
}

function openScene(direction?: 'LR' | 'TB') {
  useGraphStore.getState().addNode(parent)
  useGraphStore.setState({
    layout: toTextCardsWorkingLayout({
      nodes: {},
      nodesLR: { 'parent-1': parent.position },
      ...(direction && { nodesLRDirection: direction }),
    }),
  })
}

const generated = (id: string) => ({ id, type: 'dialogueNode', speaker: 'PNJ', line: `Réplique ${id}` })
const positionOf = (id: string) =>
  useGraphStore.getState().nodes.find((n) => n.id === id)?.position as { x: number; y: number }

async function generateForChoice(choiceIndex: number) {
  vi.mocked(graphAPI.generateNode).mockResolvedValue({
    node: generated('gen-1'),
    suggested_connections: [
      { from: 'parent-1', to: 'gen-1', via_choice_index: choiceIndex, connection_type: 'choice' },
    ],
    parent_node_id: 'parent-1',
  })
  await useGraphStore.getState().generateFromNode('parent-1', 'Suite', {
    target_choice_index: choiceIndex,
    generate_all_choices: false,
  })
}

async function generateBoth() {
  vi.mocked(graphAPI.generateNode).mockResolvedValue({
    node: undefined,
    nodes: [generated('gen-1'), generated('gen-2')],
    suggested_connections: [
      { from: 'parent-1', to: 'gen-1', via_choice_index: 0, connection_type: 'choice' },
      { from: 'parent-1', to: 'gen-2', via_choice_index: 1, connection_type: 'choice' },
    ],
    parent_node_id: 'parent-1',
  })
  await useGraphStore.getState().generateFromNode('parent-1', 'Suite', {})
}

describe('génération depuis une carte de la scène', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().clearTemplateSession()
    vi.clearAllMocks()
  })

  it('direction absente = LR : la carte générée se pose à droite de son parent', async () => {
    openScene()
    await generateForChoice(1)
    const child = positionOf('gen-1')
    expect(child.x).toBeGreaterThan(parent.position.x + TEXT_CARD_WIDTH)
  })

  it('suite vers une carte disparue : elle part vide, les autres restent', async () => {
    const choices = [
      { choiceId: 'c0', text: 'Choix 1', targetNode: 'disparue' },
      { choiceId: 'c1', text: 'Choix 2', test: 'Force:12', testSuccessNode: 'parent-1', testFailureNode: 'perdue' },
    ]
    openScene()
    useGraphStore.setState({ nodes: [{ ...parent, data: { ...parent.data, choices } }] })
    await generateForChoice(0)
    const [request] = vi.mocked(graphAPI.generateNode).mock.calls[0]
    const sent = JSON.stringify(request.parent_node_content)
    expect(sent).not.toMatch(/disparue|perdue/)
    expect(sent).toContain('"testSuccessNode":"parent-1"')
  })

  it('direction TB enregistrée : la carte générée se pose sous son parent, à la place de sa réponse', async () => {
    openScene('TB')
    await generateForChoice(1)
    const child = positionOf('gen-1')
    expect(child.y).toBeGreaterThan(parent.position.y + estimateTextCardHeight(parent))
    // Seconde des deux réponses : à droite du centre du parent.
    expect(child.x).toBeGreaterThan(parent.position.x)
  })

  it.each(['LR', 'TB'] as const)(
    'plusieurs cartes : redisposées par la disposition des cartes en %s',
    async (direction) => {
      openScene(direction)
      await generateBoth()

      expect(calculateDagreLayout).toHaveBeenCalledWith(
        expect.any(Array),
        expect.any(Array),
        expect.objectContaining({ direction, nodeSize: expect.any(Function) })
      )
      const [first, second] = [positionOf('gen-1'), positionOf('gen-2')]
      if (direction === 'LR') {
        expect(first.x).toBeGreaterThan(positionOf('parent-1').x + TEXT_CARD_WIDTH)
        expect(second.y).toBeGreaterThan(first.y)
      } else {
        expect(first.y).toBeGreaterThan(positionOf('parent-1').y)
        expect(second.x - first.x).toBeGreaterThanOrEqual(TEXT_CARD_WIDTH)
      }
    }
  )
})

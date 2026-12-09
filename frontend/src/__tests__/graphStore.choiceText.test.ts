/**
 * Story 18.6 (lot A) : `updateChoiceText` écrit le texte d'une seule réponse depuis le store
 * courant. Ids, ordre, `targetNode`, `test*Node`, barre de test et arêtes ne bougent pas.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({
    nodes: [],
    edges: [],
    metadata: { title: 'Test', filename: 'test.json' },
  }),
}))

type Mode = 'scene' | 'document' | 'direct'

function makeDocument() {
  return {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'd1',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'c1', text: 'Partir', targetNode: 'd2' },
          {
            choiceId: 'c2',
            text: 'Forcer la porte',
            test: 'Force:12',
            testCriticalFailureNode: 'd3',
            testFailureNode: 'd4',
            testSuccessNode: 'd5',
            testCriticalSuccessNode: 'd6',
          },
          { text: 'Sans identifiant', targetNode: 'd3' },
        ],
      },
      { id: 'd2', speaker: 'PNJ', line: 'Adieu' },
      { id: 'd3', speaker: 'PNJ', line: 'Aïe' },
      { id: 'd4', speaker: 'PNJ', line: 'Raté' },
      { id: 'd5', speaker: 'PNJ', line: 'Réussi' },
      { id: 'd6', speaker: 'PNJ', line: 'Brillant' },
    ],
  }
}

function layoutFor(mode: Mode): Record<string, unknown> | null {
  if (mode === 'direct') return null
  return mode === 'scene' ? toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }) : { nodes: {} }
}

function load(mode: Mode) {
  const document = makeDocument()
  const layout = layoutFor(mode)
  const projected = documentToGraph(document, layout as { nodes?: Record<string, { x: number; y: number }> })
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document: mode === 'direct' ? null : document,
    layout,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })
}

let now = 0

const state = () => useGraphStore.getState()
const choicesOf = (nodeId: string) =>
  state().nodes.find((n) => n.id === nodeId)!.data.choices as Array<Record<string, unknown>>
const docChoicesOf = (nodeId: string) =>
  ((state().document as { nodes: Array<Record<string, unknown>> }).nodes.find((n) => n.id === nodeId)!
    .choices as Array<Record<string, unknown>>)

function typeInto(choiceKey: string, text: string, stepMs = 120) {
  for (let i = 1; i <= text.length; i++) {
    state().updateChoiceText('d1', choiceKey, text.slice(0, i))
    now += stepMs
  }
}

/** Ce qui ne doit jamais bouger pendant la frappe : tout sauf les textes et étiquettes. */
function linkShape(nodes: Node[], edges: Edge[]) {
  return {
    nodeIds: nodes.map((n) => n.id).sort(),
    edges: edges
      .map((e) => `${e.id}|${e.source}|${e.sourceHandle ?? ''}|${e.target}`)
      .sort(),
    choices: (nodes.find((n) => n.id === 'd1')!.data.choices as Array<Record<string, unknown>>).map(
      (choice) => Object.fromEntries(Object.entries(choice).filter(([key]) => key !== 'text'))
    ),
  }
}

describe('graphStore.updateChoiceText (story 18.6)', () => {
  beforeEach(() => {
    now = 2_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each<Mode>(['scene', 'document', 'direct'])(
    'P0 — continuous typing in a tested response keeps ids, order, targets, bar and result edges (%s)',
    (mode) => {
      load(mode)
      const before = linkShape(state().nodes, state().edges)
      const barId = 'test-node-d1-choice-1'
      const resultEdgeIds = state()
        .edges.filter((e) => e.source === barId)
        .map((e) => e.id)
        .sort()
      expect(resultEdgeIds).toHaveLength(4)

      const text = 'Enfoncer la porte'
      for (let i = 1; i <= text.length; i++) {
        state().updateChoiceText('d1', 'c2', text.slice(0, i))
        expect(linkShape(state().nodes, state().edges)).toEqual(before)
        expect(
          state()
            .edges.filter((e) => e.source === barId)
            .map((e) => e.id)
            .sort()
        ).toEqual(resultEdgeIds)
      }

      const choices = choicesOf('d1')
      expect(choices.map((c) => c.text)).toEqual(['Partir', text, 'Sans identifiant'])
      expect(choices[1]).toMatchObject({
        choiceId: 'c2',
        testCriticalFailureNode: 'd3',
        testFailureNode: 'd4',
        testSuccessNode: 'd5',
        testCriticalSuccessNode: 'd6',
      })
      expect(state().nodes.find((n) => n.id === barId)!.data.line).toBe(text)
      if (mode !== 'direct') expect(docChoicesOf('d1')[1].text).toBe(text)
      expect(state().hasUnsavedChanges).toBe(true)
    }
  )

  it.each<Mode>(['scene', 'document', 'direct'])(
    'the edge to the next card follows the text without being recreated (%s)',
    (mode) => {
      load(mode)
      const edge = () => state().edges.find((e) => e.source === 'd1' && e.target === 'd2')!
      const edgeId = edge().id
      typeInto('c1', 'Fuir')
      expect(edge().id).toBe(edgeId)
      expect(edge().label).toBe('Fuir')
      expect(choicesOf('d1')[0]).toMatchObject({ choiceId: 'c1', targetNode: 'd2', text: 'Fuir' })
    }
  )

  it('a response without choiceId is addressed by its index key', () => {
    load('scene')
    state().updateChoiceText('d1', '__idx_2', 'Avec index')
    expect(choicesOf('d1')[2]).toEqual({ text: 'Avec index', targetNode: 'd3' })
    expect(docChoicesOf('d1')[2]).toEqual({ text: 'Avec index', targetNode: 'd3' })
  })

  it('an edge built without choiceId (index-keyed response) follows the text by its handle', () => {
    load('scene')
    const handle = 'choice:__idx_2'
    useGraphStore.setState({
      edges: state().edges.map((e) =>
        e.sourceHandle === handle ? { ...e, data: { edgeType: 'choice', choiceIndex: 2 } } : e
      ),
    })
    state().updateChoiceText('d1', '__idx_2', 'Par la poignée')
    const edge = state().edges.find((e) => e.sourceHandle === handle)
    expect(edge?.label).toContain('Par la poignée')
    expect(edge?.data).toMatchObject({ choiceText: 'Par la poignée' })
  })

  it('scene fast path equals a full reprojection of the document', () => {
    load('scene')
    typeInto('c2', 'Ouvrir *doucement*')
    typeInto('c1', '')
    state().updateChoiceText('d1', 'c1', '')

    const { document, layout, nodes, edges } = state()
    const projected = documentToGraph(
      document as never,
      layout as { nodes?: Record<string, { x: number; y: number }> }
    )
    const reference = normalizeTestBars(projected.nodes, projected.edges, layout as never)

    const comparableNodes = (list: Node[]) =>
      list.map((n) => ({ id: n.id, type: n.type, data: n.data })).sort((a, b) => a.id.localeCompare(b.id))
    const comparableEdges = (list: Edge[]) =>
      list
        .map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, label: e.label, data: e.data }))
        .sort((a, b) => a.id.localeCompare(b.id))

    expect(comparableNodes(nodes)).toEqual(comparableNodes(reference.nodes))
    expect(comparableEdges(edges)).toEqual(comparableEdges(reference.edges))
  })

  it('an emptied response is kept with its choiceId', () => {
    load('scene')
    state().updateChoiceText('d1', 'c1', '')
    expect(choicesOf('d1')).toHaveLength(3)
    expect(choicesOf('d1')[0]).toEqual({ choiceId: 'c1', text: '', targetNode: 'd2' })
  })

  it('a typing burst is one undo step; another response or the line opens another', () => {
    load('scene')
    typeInto('c1', 'Fuir')
    expect(state().undoStack).toHaveLength(1)

    typeInto('c2', 'Pousser')
    expect(state().undoStack).toHaveLength(2)

    const d1 = state().nodes.find((n) => n.id === 'd1')!
    state().updateNode('d1', { data: { ...d1.data, line: 'Salut' } })
    expect(state().undoStack).toHaveLength(3)

    typeInto('c2', 'Pousser fort')
    expect(state().undoStack).toHaveLength(4)

    state().undo()
    expect(choicesOf('d1')[1].text).toBe('Pousser')
    state().undo()
    expect(state().nodes.find((n) => n.id === 'd1')!.data.line).toBe('Bonjour')
    state().undo()
    expect(choicesOf('d1')[1].text).toBe('Forcer la porte')
    state().undo()
    expect(choicesOf('d1')[0].text).toBe('Partir')
    expect(state().edges.find((e) => e.source === 'd1' && e.target === 'd2')!.label).toBe('Partir')
  })

  it('an unchanged text or an unknown response writes nothing', () => {
    load('scene')
    state().updateChoiceText('d1', 'c1', 'Partir')
    state().updateChoiceText('d1', 'inconnu', 'X')
    state().updateChoiceText('absent', 'c1', 'X')
    expect(state().undoStack).toHaveLength(0)
    expect(state().hasUnsavedChanges).toBe(false)
  })
})

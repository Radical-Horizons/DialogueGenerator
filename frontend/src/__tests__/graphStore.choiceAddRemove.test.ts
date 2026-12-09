/**
 * Story 18.6 (lot B) : `addChoice` et `removeChoice`. Ids libres sans doublon, 2a (la première
 * réponse prend la suite écrite), 3a (la dernière se retire), barres de test et issues qui
 * suivent, une étape d'undo chacun, jamais fondue avec une frappe.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { maxChoicesOf, nextFreeChoiceId } from '../utils/stableChoiceId'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({
    nodes: [],
    edges: [],
    metadata: { title: 'Test', filename: 'test.json' },
  }),
}))

type Mode = 'scene' | 'document'

function makeDocument() {
  return {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'd1',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'choice_d1_0', text: 'Partir', targetNode: 'd2' },
          {
            choiceId: 'choice_d1_1',
            text: 'Forcer la porte',
            test: 'Force:12',
            testCriticalFailureNode: 'd3',
            testFailureNode: 'd4',
            testSuccessNode: 'd5',
            testCriticalSuccessNode: 'd6',
          },
          { choiceId: 'choice_d1_2', text: 'Rester', targetNode: 'd3' },
        ],
      },
      { id: 'd2', speaker: 'PNJ', line: 'Adieu', nextNode: 'd7' },
      { id: 'd3', speaker: 'PNJ', line: 'Aïe' },
      { id: 'd4', speaker: 'PNJ', line: 'Raté' },
      { id: 'd5', speaker: 'PNJ', line: 'Réussi' },
      { id: 'd6', speaker: 'PNJ', line: 'Brillant' },
      { id: 'd7', speaker: 'PNJ', line: 'Fin' },
      { id: 'd8', speaker: 'PNJ', line: 'Sans suite' },
    ],
  }
}

function load(mode: Mode) {
  const document = makeDocument()
  const layout = mode === 'scene' ? toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} }) : { nodes: {} }
  const projected = documentToGraph(document, layout as { nodes?: Record<string, { x: number; y: number }> })
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document,
    layout,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })
}

let now = 0
const state = () => useGraphStore.getState()
const nodeOf = (id: string) => state().nodes.find((n) => n.id === id)
const choicesOf = (id: string) => (nodeOf(id)?.data.choices ?? []) as Array<Record<string, unknown>>
const docNodeOf = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown>> }).nodes.find((n) => n.id === id)!
const choiceEdgesOf = (id: string) =>
  state().edges.filter(
    (e) => e.source === id && (e.data as { edgeType?: string } | undefined)?.edgeType === 'choice'
  )

describe('utils stableChoiceId (story 18.6, lot B)', () => {
  it('nextFreeChoiceId : premier index libre, aucun doublon', () => {
    expect(nextFreeChoiceId('n', [])).toBe('choice_n_0')
    expect(nextFreeChoiceId('n', [{ choiceId: 'choice_n_0' }, { choiceId: 'choice_n_2' }])).toBe('choice_n_1')
    // Une réponse sans id recevra `choice_n_1` à l'enregistrement : cet id lui est réservé.
    expect(nextFreeChoiceId('n', [{ choiceId: 'choice_n_0' }, { text: 'sans id' }])).toBe('choice_n_2')
    expect(nextFreeChoiceId('n', [{ text: 'sans id' }])).toBe('choice_n_1')
  })

  it('maxChoicesOf : 8, 4 en mode cutscene', () => {
    expect(maxChoicesOf({})).toBe(8)
    expect(maxChoicesOf({ cutsceneMode: true })).toBe(4)
  })
})

describe.each<Mode>(['scene', 'document'])('graphStore addChoice / removeChoice (%s)', (mode) => {
  beforeEach(() => {
    now = 3_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    load(mode)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('ajoute une réponse vide vers END, au premier id libre, en une étape d’undo', () => {
    const key = state().addChoice('d1')
    expect(key).toBe('choice_d1_3')
    const choices = choicesOf('d1')
    expect(choices).toHaveLength(4)
    expect(choices[3]).toMatchObject({ choiceId: 'choice_d1_3', text: '', targetNode: 'END' })
    expect(docNodeOf('d1').choices).toHaveLength(4)
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)

    state().undo()
    expect(choicesOf('d1')).toHaveLength(3)
  })

  it('après une suppression, l’ajout reprend l’id libéré, sans doublon', () => {
    expect(state().removeChoice('d1', 'choice_d1_1')).toBe(true)
    expect(choicesOf('d1').map((c) => c.choiceId)).toEqual(['choice_d1_0', 'choice_d1_2'])
    expect(state().addChoice('d1')).toBe('choice_d1_1')
    const ids = choicesOf('d1').map((c) => c.choiceId)
    expect(ids).toEqual(['choice_d1_0', 'choice_d1_2', 'choice_d1_1'])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('2a : la première réponse d’une réplique prend sa suite écrite, le lien reste', () => {
    expect(nodeOf('d2')!.data.nextNode).toBe('d7')
    const key = state().addChoice('d2')
    expect(key).toBe('choice_d2_0')
    expect(choicesOf('d2')).toEqual([
      expect.objectContaining({ choiceId: 'choice_d2_0', text: '', targetNode: 'd7' }),
    ])
    expect(nodeOf('d2')!.data.nextNode).toBeUndefined()
    expect(docNodeOf('d2').nextNode).toBeUndefined()
    expect(choiceEdgesOf('d2').map((e) => e.target)).toEqual(['d7'])
    expect(
      state().edges.filter(
        (e) => e.source === 'd2' && (e.data as { edgeType?: string } | undefined)?.edgeType === 'nextNode'
      )
    ).toEqual([])
  })

  it('réplique sans suite écrite : la première réponse va vers END', () => {
    state().addChoice('d8')
    expect(choicesOf('d8')).toEqual([expect.objectContaining({ targetNode: 'END' })])
  })

  it('masqué au maximum du schéma : 8, 4 en cutscene', () => {
    for (let i = 0; i < 5; i++) expect(state().addChoice('d1')).not.toBeNull()
    expect(choicesOf('d1')).toHaveLength(8)
    expect(state().addChoice('d1')).toBeNull()
    expect(choicesOf('d1')).toHaveLength(8)

    load(mode)
    const doc = state().document as { nodes: Array<Record<string, unknown>> }
    doc.nodes[0].cutsceneMode = true
    useGraphStore.setState({
      nodes: state().nodes.map((n) => (n.id === 'd1' ? { ...n, data: { ...n.data, cutsceneMode: true } } : n)),
    })
    expect(state().addChoice('d1')).not.toBeNull()
    expect(state().addChoice('d1')).toBeNull()
  })

  it('retire une réponse testée : barre et arêtes de résultat parties, issues gardées détachées', () => {
    expect(state().nodes.some((n) => n.id === 'test-node-d1-choice-1')).toBe(true)
    expect(state().removeChoice('d1', 'choice_d1_1')).toBe(true)

    expect(choicesOf('d1').map((c) => c.choiceId)).toEqual(['choice_d1_0', 'choice_d1_2'])
    expect(state().nodes.some((n) => n.type === 'testNode')).toBe(false)
    expect(state().edges.some((e) => e.source.startsWith('test-node-d1-'))).toBe(false)
    for (const issue of ['d3', 'd4', 'd5', 'd6']) expect(nodeOf(issue)).toBeDefined()
    // Les réponses restantes gardent leur cible.
    expect(choiceEdgesOf('d1').map((e) => e.target).sort()).toEqual(['d2', 'd3'])
    expect(state().undoStack).toHaveLength(1)

    state().undo()
    expect(choicesOf('d1').map((c) => c.choiceId)).toEqual(['choice_d1_0', 'choice_d1_1', 'choice_d1_2'])
    expect(choicesOf('d1')[1]).toMatchObject({ testSuccessNode: 'd5', testFailureNode: 'd4' })
    expect(state().nodes.some((n) => n.id === 'test-node-d1-choice-1')).toBe(true)
  })

  it('retirer la réponse d’avant une barre de test garde le test sur la bonne réponse', () => {
    state().removeChoice('d1', 'choice_d1_0')
    expect(choicesOf('d1')[0]).toMatchObject({ choiceId: 'choice_d1_1', test: 'Force:12', testSuccessNode: 'd5' })
    const bar = nodeOf('test-node-d1-choice-0')
    expect(bar).toBeDefined()
    expect(state().nodes.some((n) => n.id === 'test-node-d1-choice-1')).toBe(false)
  })

  it('3a : la dernière réponse se retire, la réplique redevient « SUITE → » sans suite', () => {
    state().removeChoice('d1', 'choice_d1_0')
    state().removeChoice('d1', 'choice_d1_1')
    state().removeChoice('d1', 'choice_d1_2')
    expect(choicesOf('d1')).toEqual([])
    expect(docNodeOf('d1').choices).toBeUndefined()
    expect(nodeOf('d1')!.data.nextNode ?? '').toBe('')
    expect(state().edges.filter((e) => e.source === 'd1')).toEqual([])
    expect(nodeOf('d2')).toBeDefined()
    expect(state().undoStack).toHaveLength(3)
  })

  it('une réponse introuvable : rien, faux', () => {
    expect(state().removeChoice('d1', 'inconnue')).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })

  it('ajout et suppression ne se fondent jamais avec une frappe', () => {
    state().updateChoiceText('d1', 'choice_d1_0', 'Partir v')
    now += 100
    const key = state().addChoice('d1')!
    now += 100
    state().updateChoiceText('d1', key, 'N')
    now += 100
    state().updateChoiceText('d1', key, 'No')
    expect(state().undoStack).toHaveLength(3)

    now += 100
    state().removeChoice('d1', 'choice_d1_2')
    now += 100
    state().updateChoiceText('d1', 'choice_d1_0', 'Partir vite')
    expect(state().undoStack).toHaveLength(5)

    state().undo()
    expect(choicesOf('d1')[0].text).toBe('Partir v')
    expect(choicesOf('d1').map((c) => c.choiceId)).toEqual(['choice_d1_0', 'choice_d1_1', 'choice_d1_3'])
    state().undo()
    expect(choicesOf('d1').map((c) => c.choiceId)).toEqual([
      'choice_d1_0',
      'choice_d1_1',
      'choice_d1_2',
      'choice_d1_3',
    ])
    state().undo()
    expect(choicesOf('d1')[3].text).toBe('')
    state().undo()
    expect(choicesOf('d1')).toHaveLength(3)
  })

  it('une barre de test sélectionnée qui disparaît rend la sélection à la réplique', () => {
    useGraphStore.setState({ selectedNodeId: 'test-node-d1-choice-1', selectedNodeIds: ['test-node-d1-choice-1'] })
    state().removeChoice('d1', 'choice_d1_1')
    expect(state().selectedNodeId).toBe('d1')
    expect(state().selectedNodeIds).toEqual(['d1'])
  })
})

/**
 * Story 20.9 lot A : `updateChoiceMechanics`, l'écriture des mécaniques d'une réponse depuis le
 * popover. Un champ à la fois, une étape d'undo par rafale sur ce champ ; un vide retire le champ ;
 * poser un test sur une réponse suivie en fait l'issue « Réussite », le retirer détache ses issues.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))

function load() {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'd1',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'c0', text: 'Partir' },
          { choiceId: 'c1', text: 'Forcer', test: 'Force:12', testSuccessNode: 'd2', testFailureNode: 'd3' },
          { choiceId: 'c2', text: 'Rester', targetNode: 'd2' },
          { choiceId: 'c3', text: 'Finir', targetNode: 'END', intendedEnd: true },
          { choiceId: 'c4', text: 'Tenter', test: 'Force+Lutte:10', testSuccessNode: 'd3', testFailureNode: 'END' },
        ],
      },
      { id: 'd2', speaker: 'PNJ', line: 'Bien' },
      { id: 'd3', speaker: 'PNJ', line: 'Raté' },
    ],
  }
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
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

const state = () => useGraphStore.getState()
const choice = (key: string) =>
  ((state().nodes.find((n) => n.id === 'd1')?.data.choices ?? []) as Array<Record<string, unknown>>).find(
    (c) => c.choiceId === key
  )!
const docChoice = (key: string) =>
  (
    (state().document as { nodes: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }).nodes.find(
      (n) => n.id === 'd1'
    )!.choices ?? []
  ).find((c) => c.choiceId === key)!
const write = (key: string, field: Parameters<ReturnType<typeof state>['updateChoiceMechanics']>[2], value: unknown) =>
  state().updateChoiceMechanics('d1', key, field, value)
const testBars = () => state().nodes.filter((n) => n.type === 'testNode')

describe('graphStore — mécaniques d’une réponse (story 20.9 lot A)', () => {
  beforeEach(load)

  it('respect +1 : écrit au graphe et au document, une étape d’undo, rien d’autre ne bouge', () => {
    const before = { ...docChoice('c2') }
    expect(write('c2', 'respectDelta', 1)).toBe(true)
    expect(choice('c2').respectDelta).toBe(1)
    expect(docChoice('c2')).toEqual({ ...before, respectDelta: 1 })
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)
  })

  it('un delta vidé ou NaN retire le champ ; même valeur = aucun changement', () => {
    write('c0', 'influenceDelta', '2')
    expect(docChoice('c0').influenceDelta).toBe(2)
    expect(write('c0', 'influenceDelta', 2)).toBe(false)
    write('c0', 'influenceDelta', '')
    expect('influenceDelta' in docChoice('c0')).toBe(false)
    expect('influenceDelta' in choice('c0')).toBe(false)
    write('c0', 'influenceDelta', 3)
    write('c0', 'influenceDelta', Number.NaN)
    expect('influenceDelta' in docChoice('c0')).toBe(false)
  })

  it('delta décimal arrondi à l’entier ; 0 vaut vide', () => {
    write('c0', 'respectDelta', '1.5')
    expect(docChoice('c0').respectDelta).toBe(2)
    write('c0', 'respectDelta', -2.4)
    expect(docChoice('c0').respectDelta).toBe(-2)
    write('c0', 'respectDelta', '0')
    expect('respectDelta' in docChoice('c0')).toBe(false)
    write('c0', 'influenceDelta', 0.2)
    expect('influenceDelta' in docChoice('c0')).toBe(false)
  })

  it('test posé sur une réponse aux issues résiduelles : elles partent, seule la cible devient « Réussite »', () => {
    useGraphStore.setState((st) => ({
      document: {
        ...(st.document as Record<string, unknown>),
        nodes: (st.document as { nodes: Array<Record<string, unknown>> }).nodes.map((n) =>
          n.id === 'd1'
            ? {
                ...n,
                choices: (n.choices as Array<Record<string, unknown>>).map((c) =>
                  c.choiceId === 'c2' ? { ...c, testFailureNode: 'd3', testCriticalSuccessNode: 'd3' } : c
                ),
              }
            : n
        ),
      },
    }))
    write('c2', 'test', 'Raison+Artisanat:12')
    expect(docChoice('c2')).toEqual({ choiceId: 'c2', text: 'Rester', test: 'Raison+Artisanat:12', testSuccessNode: 'd2' })
  })

  it('bloc de conditions vide, liste d’effets ou de traits vide : champ retiré', () => {
    write('c0', 'visibilityConditions', { mode: 'all', items: [{ kind: 'flag', flag: 'x', expected: true }] })
    expect(docChoice('c0').visibilityConditions).toBeDefined()
    write('c0', 'visibilityConditions', { mode: 'all', items: [] })
    expect('visibilityConditions' in docChoice('c0')).toBe(false)
    write('c0', 'choiceEffects', [])
    expect('choiceEffects' in docChoice('c0')).toBe(false)
    write('c0', 'traitRequirements', [{ trait: 'Courage', minValue: 2 }])
    expect(docChoice('c0').traitRequirements).toEqual([{ trait: 'Courage', minValue: 2 }])
    write('c0', 'traitRequirements', [])
    expect('traitRequirements' in docChoice('c0')).toBe(false)
  })

  it('une rafale sur un même champ = une étape d’undo ; un autre champ en ouvre une autre', () => {
    write('c0', 'respectDelta', 1)
    write('c0', 'respectDelta', 12)
    expect(state().undoStack).toHaveLength(1)
    write('c0', 'influenceDelta', -1)
    expect(state().undoStack).toHaveLength(2)
    state().undo()
    expect(docChoice('c0').respectDelta).toBe(12)
    expect('influenceDelta' in docChoice('c0')).toBe(false)
    state().undo()
    expect('respectDelta' in docChoice('c0')).toBe(false)
  })

  it('test posé sur une réponse suivie : sa carte devient l’issue « Réussite », les 3 autres à écrire, une étape d’undo', () => {
    expect(write('c2', 'test', 'Raison+Artisanat:12')).toBe(true)
    expect(docChoice('c2')).toMatchObject({ test: 'Raison+Artisanat:12', testSuccessNode: 'd2' })
    expect('targetNode' in docChoice('c2')).toBe(false)
    for (const outcome of ['testFailureNode', 'testCriticalSuccessNode', 'testCriticalFailureNode']) {
      expect(outcome in docChoice('c2')).toBe(false)
    }
    expect(testBars()).toHaveLength(3)
    expect(state().undoStack).toHaveLength(1)
    // La frappe suivante dans le test ne se fond pas dans le geste qui l'a posé.
    write('c2', 'test', 'Raison+Artisanat:14')
    expect(state().undoStack).toHaveLength(2)
    state().undo()
    state().undo()
    expect(docChoice('c2')).toMatchObject({ targetNode: 'd2' })
    expect('test' in docChoice('c2')).toBe(false)
    expect('testSuccessNode' in docChoice('c2')).toBe(false)
  })

  it('test posé sur une réponse sans suite : 4 issues à écrire, aucune cible inventée', () => {
    write('c0', 'test', 'Force+Lutte:10')
    expect(docChoice('c0').test).toBe('Force+Lutte:10')
    for (const outcome of ['targetNode', 'testSuccessNode', 'testFailureNode', 'testCriticalSuccessNode', 'testCriticalFailureNode']) {
      expect(outcome in docChoice('c0')).toBe(false)
    }
  })

  it('test posé sur une fin voulue (`END`) : ni `targetNode` ni `intendedEnd` ne restent', () => {
    write('c3', 'test', 'Force+Lutte:10')
    expect(docChoice('c3')).toEqual({ choiceId: 'c3', text: 'Finir', test: 'Force+Lutte:10' })
    expect(choice('c3')).toEqual({ choiceId: 'c3', text: 'Finir', test: 'Force+Lutte:10' })
    state().undo()
    expect(docChoice('c3')).toMatchObject({ targetNode: 'END', intendedEnd: true })
  })

  it('test retiré avec deux issues écrites : test et issues partent, les cartes restent détachées, cible `END` ; CTRL+Z les raccroche', () => {
    expect(write('c1', 'test', undefined)).toBe(true)
    expect(docChoice('c1')).toEqual({ choiceId: 'c1', text: 'Forcer', targetNode: 'END' })
    expect(state().nodes.some((n) => n.id === 'd2')).toBe(true)
    expect(state().nodes.some((n) => n.id === 'd3')).toBe(true)
    expect(testBars()).toHaveLength(1)
    expect(state().edges.some((e) => e.target === 'd3' && e.source.includes('choice-1'))).toBe(false)
    state().undo()
    expect(docChoice('c1')).toMatchObject({ test: 'Force:12', testSuccessNode: 'd2', testFailureNode: 'd3' })
    expect('targetNode' in docChoice('c1')).toBe(false)
    expect(testBars()).toHaveLength(2)
  })

  it('test retiré quand « Réussite » est la seule issue écrite : elle redevient la cible de la réponse', () => {
    write('c4', 'test', undefined)
    expect(docChoice('c4')).toEqual({ choiceId: 'c4', text: 'Tenter', targetNode: 'd3' })
    expect(state().edges.some((e) => e.source === 'd1' && e.target === 'd3')).toBe(true)
  })

  it('pose puis retrait : la réponse suivie retrouve sa cible', () => {
    write('c2', 'test', 'Raison+Artisanat:12')
    write('c2', 'test', undefined)
    expect(docChoice('c2')).toEqual({ choiceId: 'c2', text: 'Rester', targetNode: 'd2' })
  })

  it('n’écrit jamais `text`, `choiceId` ni les cibles d’une autre réponse', () => {
    const others = [{ ...docChoice('c1') }, { ...docChoice('c2') }]
    write('c0', 'respectDelta', 2)
    write('c0', 'test', 'Force+Lutte:10')
    expect(docChoice('c0')).toMatchObject({ choiceId: 'c0', text: 'Partir' })
    expect([docChoice('c1'), docChoice('c2')]).toEqual(others)
  })

  it('réponse ou nœud inconnu : refusé, sans étape d’undo', () => {
    expect(write('zz', 'respectDelta', 1)).toBe(false)
    expect(state().updateChoiceMechanics('nope', 'c0', 'respectDelta', 1)).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })
})

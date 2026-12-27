/**
 * Story 20.8 : relier une issue depuis sa réponse, et ce qui en reste à l'enregistrement
 * (`END` conservé, aucune issue sur une réponse dont le test a été retiré).
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { buildSavePayload } from '../utils/graphSavePayload'
import { documentToGraph } from '../utils/documentToGraph'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

const document = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      line: 's',
      choices: [{ choiceId: 'c0', text: 'T', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'END' }],
    },
    { id: 'a', line: 'a' },
    { id: 'b', line: 'b' },
  ],
}

const state = () => useGraphStore.getState()
const savedChoice = () =>
  (buildSavePayload(state()).document as { nodes: Array<{ choices: Array<Record<string, unknown>> }> }).nodes[0].choices[0]
const barEdges = () => state().edges.filter((e) => e.source === 'test-node-START-choice-0')

describe('linkTestOutcome', () => {
  beforeEach(() => {
    state().resetGraph()
    const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
    useGraphStore.setState({
      ...documentToGraph(document, layout as never),
      document,
      layout,
      undoStack: [],
      redoStack: [],
    })
  })

  it('remplace la suite de l’issue, garde les autres (`END` compris), une étape d’annulation', () => {
    state().linkTestOutcome('START', 0, 'success', 'b')
    expect(savedChoice()).toMatchObject({ testSuccessNode: 'b', testFailureNode: 'END' })
    expect(barEdges().filter((e) => e.sourceHandle === 'success').map((e) => e.target)).toEqual(['b'])
    expect(state().undoStack).toHaveLength(1)
    state().undo()
    expect(savedChoice()).toMatchObject({ testSuccessNode: 'a', testFailureNode: 'END' })
  })

  it('même cible, ou carte de la réponse elle-même : rien ne change', () => {
    state().linkTestOutcome('START', 0, 'success', 'a')
    state().linkTestOutcome('START', 0, 'critical-success', 'START')
    expect(state().undoStack).toHaveLength(0)
    expect(savedChoice().testCriticalSuccessNode).toBeUndefined()
  })

  it('deux issues vers la même carte : deux liens', () => {
    state().linkTestOutcome('START', 0, 'critical-success', 'a')
    expect(barEdges().filter((e) => e.target === 'a')).toHaveLength(2)
  })

  it('carte dont l’id contient « -choice- » : l’issue reliée s’enregistre', () => {
    const renamed = { ...document, nodes: document.nodes.map((n) => (n.id === 'START' ? { ...n, id: 'node-choice-porte' } : n)) }
    const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
    useGraphStore.setState({ ...documentToGraph(renamed, layout as never), document: renamed, layout })
    state().linkTestOutcome('node-choice-porte', 0, 'success', 'b')
    expect(savedChoice()).toMatchObject({ testSuccessNode: 'b' })
  })

  it('test retiré de la réponse : aucune issue à l’enregistrement', () => {
    const choices = state().nodes.find((n) => n.id === 'START')!.data.choices as Array<Record<string, unknown>>
    state().updateNode('START', { data: { choices: choices.map((c) => ({ ...c, test: '' })) } } as never)
    expect(Object.keys(savedChoice()).filter((key) => /^test.+Node$/.test(key))).toEqual([])
  })

  it('recherche et locuteurs ignorent les barres', () => {
    expect(state().findNodesByQuery('test-node').map((n) => n.id)).toEqual([])
  })
})

describe('test fait de seuls blancs', () => {
  it('la réponse se lit sans test : sa suite se dessine, se relie et s’enregistre', () => {
    const blank = {
      schemaVersion: '1.1.0',
      nodes: [
        { id: 'START', line: 's', choices: [{ choiceId: 'c0', text: 'T', test: '  ', targetNode: 'a' }] },
        { id: 'a', line: 'a' },
        { id: 'b', line: 'b' },
      ],
    }
    state().resetGraph()
    const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
    useGraphStore.setState({ ...documentToGraph(blank, layout as never), document: blank, layout })
    expect(state().nodes.map((n) => n.id)).toEqual(['START', 'a', 'b'])
    expect(savedChoice()).toMatchObject({ test: '  ', targetNode: 'a' })

    state().connectNodes('START', 'b', 0, 'choice')
    expect((state().nodes[0].data.choices as Array<{ targetNode?: string }>)[0].targetNode).toBe('b')
    expect(savedChoice()).toMatchObject({ test: '  ', targetNode: 'b' })
  })
})

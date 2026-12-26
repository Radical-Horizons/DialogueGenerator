/**
 * Liens du graphe : ce que devient le document quand un fil est posé, remplacé ou retiré, et ce qui
 * n'est pas une étape d'annulation.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openScene } from '../testFixtures/openScene'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { NEXT_EDGE_COLOR, stableChoiceEdgeId } from '../utils/graphEdgeBuilders'

vi.mock('../api/graph', () => ({}))

const BAR = 'test-node-START-choice-1'

const document = {
  schemaVersion: '1.1.0',
  nodes: [
    {
      id: 'START',
      line: 's',
      choices: [
        { choiceId: 'c0', text: 'Partir', targetNode: 'a' },
        { choiceId: 'c1', text: 'Forcer', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'b' },
        { choiceId: 'c2', text: 'Rester', targetNode: 'b' },
      ],
    },
    { id: 'a', line: 'a', nextNode: 'b' },
    { id: 'b', line: 'b' },
  ],
}

const state = () => useGraphStore.getState()
const storedNode = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown> & { id: string }> }).nodes.find((n) => n.id === id)!
const storedChoice = (key: string) =>
  (storedNode('START').choices as Array<Record<string, unknown>>).find((c) => c.choiceId === key)!
const edge = (source: string, target: string, handle?: string) =>
  state().edges.filter((e) => e.source === source && e.target === target && (!handle || e.sourceHandle === handle))

beforeEach(() => {
  state().resetGraph()
  openScene({ ...documentToGraph(document, null), undoStack: [], redoStack: [], hasUnsavedChanges: false })
})

describe('connectNodes', () => {
  it.each(['test-critical-failure', 'critical-failure'])('« %s » suffit à désigner le port de l’issue', (type) => {
    state().connectNodes(BAR, 'a', undefined, type)
    expect(storedChoice('c1')).toMatchObject({ testCriticalFailureNode: 'a', testSuccessNode: 'a', testFailureNode: 'b' })
    expect(edge(BAR, 'a', 'critical-failure')).toHaveLength(1)
  })

  it('relier ailleurs une réponse déjà suivie remplace son fil, sans toucher aux autres réponses', () => {
    state().connectNodes('START', 'b', 0, 'choice')
    const id = stableChoiceEdgeId('START', 'c0')
    expect(state().edges.filter((e) => e.id === id).map((e) => e.target)).toEqual(['b'])
    expect(storedChoice('c0').targetNode).toBe('b')
    expect(storedChoice('c2').targetNode).toBe('b')
    expect(state().dialogueMetadata).toMatchObject({
      node_count: state().nodes.length,
      edge_count: state().edges.length,
    })
    expect(state().undoStack).toHaveLength(1)
  })

  it('un fil déjà posé, ou un choix que rien ne désigne, ne change rien', () => {
    state().connectNodes('b', 'a', undefined, 'nextNode')
    const { edges, undoStack } = state()
    state().connectNodes('b', 'a', undefined, 'nextNode')
    state().connectNodes('START', 'b', null, 'choice')
    expect(state().edges).toBe(edges)
    expect(state().undoStack).toBe(undoStack)
  })

  it('dans une étape déjà ouverte : ni instantané, ni scène marquée modifiée', () => {
    state().connectNodes('b', 'a', undefined, 'nextNode', undefined, { skipUndo: true, skipMarkDirty: true })
    expect(storedNode('b').nextNode).toBe('a')
    expect(state().undoStack).toHaveLength(0)
    expect(state().hasUnsavedChanges).toBe(false)
  })
})

describe('disconnectNodes', () => {
  it('réponse : seule la sienne perd sa cible', () => {
    state().disconnectNodes(stableChoiceEdgeId('START', 'c0'))
    expect(storedChoice('c0').targetNode).toBe('END')
    expect(storedChoice('c2').targetNode).toBe('b')
    expect(edge('START', 'a')).toHaveLength(0)
    expect(state().undoStack).toHaveLength(1)
  })

  it('issue : son champ part, les autres issues et les autres réponses restent', () => {
    state().disconnectNodes(edge(BAR, 'a', 'success')[0].id)
    expect(storedChoice('c1')).not.toHaveProperty('testSuccessNode')
    expect(storedChoice('c1')).toMatchObject({ test: 'Force:12', testFailureNode: 'b' })
    expect(storedChoice('c0').targetNode).toBe('a')
    expect(edge(BAR, 'a')).toHaveLength(0)
    expect(edge(BAR, 'b', 'failure')).toHaveLength(1)
    expect(state().nodes.find((n) => n.id === BAR)?.data.successNode).toBeUndefined()
  })

  it('suite d’une réplique : la réplique n’en a plus', () => {
    state().disconnectNodes(edge('a', 'b')[0].id)
    expect(storedNode('a').nextNode || null).toBeNull()
    expect(edge('a', 'b')).toHaveLength(0)
    expect(state().dialogueMetadata.edge_count).toBe(state().edges.length)
  })

  it('fil inconnu : aucune étape', () => {
    state().disconnectNodes('inconnu')
    expect(state().undoStack).toHaveLength(0)
  })
})

describe('unlinkChoiceTarget', () => {
  it('rien à retirer : barre de test, aucun champ, issue jamais écrite', () => {
    expect(state().unlinkChoiceTarget(BAR, 'c1', 'testSuccessNode')).toBe(false)
    expect(state().unlinkChoiceTarget('START', 'c0', [])).toBe(false)
    expect(state().unlinkChoiceTarget('START', 'c1', 'testCriticalSuccessNode')).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })

  it('d’une réponse, jamais la suite de la réplique ; de la réplique, jamais une réponse', () => {
    expect(state().unlinkChoiceTarget('START', 'c0', ['nextNode'])).toBe(false)
    expect(state().unlinkChoiceTarget('a', null, ['targetNode'])).toBe(false)
    expect(storedNode('a').nextNode).toBe('b')
  })
})

describe('normalizeEdgeColors', () => {
  it('redonne aux fils la couleur de leur genre, sans étape ni scène modifiée', () => {
    useGraphStore.setState((s) => ({
      edges: s.edges.map((e) => (e.source === 'a' ? { ...e, style: { stroke: 'red', opacity: 0.5 } } : e)),
    }))
    expect(state().normalizeEdgeColors({ skipMarkDirty: true })).toBe(true)
    expect(edge('a', 'b')[0].style).toEqual({ stroke: NEXT_EDGE_COLOR, opacity: 0.5 })
    expect(state().undoStack).toHaveLength(0)
    expect(state().hasUnsavedChanges).toBe(false)

    const { edges } = state()
    expect(state().normalizeEdgeColors()).toBe(false)
    expect(state().edges).toBe(edges)
  })

  it('laisse un fil dont le genre ne dit pas la couleur', () => {
    openScene({ nodes: state().nodes, edges: [{ id: 'e', source: 'a', target: 'b', style: { stroke: 'red' } }] })
    expect(state().normalizeEdgeColors()).toBe(false)
  })
})

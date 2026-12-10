/** Story 20.8 : projection du graphe du store vers les cartes, liens lointains, bouts de gouttière. */
import { describe, expect, it } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { documentToGraph } from './documentToGraph'
import {
  absentOutcomeTargets,
  cardIdOf,
  findFarEdgeIds,
  gutterEnds,
  incomingOutcomesByCard,
  isOutcomeWritten,
  projectTextCardGraph,
  spreadGutterLabels,
  toGutterEdges,
  withoutAbsentOutcomes,
} from './textCardGraph'
import { choicePortId, outcomePortId, parseChoicePort } from './choiceHandleIndex'

const project = (nodes: Array<Record<string, unknown>>) => {
  const graph = documentToGraph({ schemaVersion: '1.1.0', nodes }, undefined)
  return { store: graph, ...projectTextCardGraph(graph.nodes, graph.edges) }
}
const links = (edges: Edge[]) => edges.map((e) => `${e.source}>${e.target}`)

const tested = {
  id: 'START',
  line: 'x',
  choices: [{ choiceId: 'c0', text: 'T', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'END' }],
}

describe('projectTextCardGraph', () => {
  it('aucune barre, l’issue part de la réponse, `END` n’a pas de lien', () => {
    const { nodes, edges, store } = project([tested, { id: 'a', line: 'a' }])
    expect(store.nodes.some((n) => n.type === 'testNode')).toBe(true)
    expect(nodes.every((n) => n.type !== 'testNode')).toBe(true)
    expect(edges.map((e) => [e.source, e.sourceHandle, e.target])).toEqual([['START', 'choice:c0:success', 'a']])
  })

  it('même lien de store, même objet dessiné', () => {
    const { store, edges } = project([tested, { id: 'a', line: 'a' }])
    expect(projectTextCardGraph([...store.nodes], [...store.edges]).edges[0]).toBe(edges[0])
  })

  it('lien de barre que la réponse ne porte plus : non dessiné', () => {
    const { store } = project([tested, { id: 'a', line: 'a' }])
    const nodes = store.nodes.map((n) =>
      n.id === 'START' ? { ...n, data: { ...n.data, choices: [{ ...tested.choices[0], testSuccessNode: 'b' }] } } : n
    )
    expect(projectTextCardGraph(nodes, store.edges).edges).toEqual([])
  })

  it('cardIdOf : une barre renvoie à sa carte', () => {
    const { store } = project([tested, { id: 'a', line: 'a' }])
    expect(cardIdOf('test-node-START-choice-0', store.nodes)).toBe('START')
    expect(cardIdOf('a', store.nodes)).toBe('a')
  })
})

describe('ports', () => {
  it('aller-retour entre port, réponse et issue, même avec un `:` dans la clé', () => {
    const nodes = [
      { id: 'n', position: { x: 0, y: 0 }, data: { choices: [{ text: 'a' }, { choiceId: 'k:1', text: 'b' }] } },
    ] as Node[]
    expect(parseChoicePort('n', choicePortId('k:1'), nodes)).toEqual({ choiceIndex: 1 })
    expect(parseChoicePort('n', outcomePortId('k:1', 'critical-failure'), nodes)).toEqual({
      choiceIndex: 1,
      outcome: 'critical-failure',
    })
  })
})

describe('issue écrite ou à écrire', () => {
  it('`END`, vide ou carte absente : à écrire', () => {
    expect([undefined, '', 'END', 'x'].map((target) => isOutcomeWritten(target, ['x']))).toEqual([false, false, false, false])
    expect(isOutcomeWritten('a')).toBe(true)
  })

  it('withoutAbsentOutcomes ne retire que les cibles disparues', () => {
    const card = { data: { choices: [{ text: 'T', test: 'Force:12', testSuccessNode: 'a', testFailureNode: 'x' }] } }
    const ids = new Set(['a'])
    expect(withoutAbsentOutcomes(card, ids).data.choices[0]).toEqual({ text: 'T', test: 'Force:12', testSuccessNode: 'a' })
    const whole = { data: { choices: [{ text: 'T', test: 'Force:12', testSuccessNode: 'a' }] } }
    expect(withoutAbsentOutcomes(whole, ids)).toBe(whole)
  })

  it('réponse sans test : sa cible disparue compte comme une issue, `END` reste', () => {
    const card = {
      data: { choices: [{ text: 'A', targetNode: 'x' }, { text: 'B', targetNode: 'END' }, { text: 'C', targetNode: 'a' }] },
    }
    expect(absentOutcomeTargets(card, new Set(['a']))).toEqual(['x'])
    expect(withoutAbsentOutcomes(card, new Set(['a'])).data.choices).toEqual([
      { text: 'A' },
      { text: 'B', targetNode: 'END' },
      { text: 'C', targetNode: 'a' },
    ])
  })
})

describe('liens lointains', () => {
  const choice = (id: string, targetNode: string) => ({ choiceId: id, text: id, targetNode })
  const { nodes, edges } = project([
    { id: 'START', line: 's', choices: [choice('s0', 'a'), choice('s1', 'b'), choice('s2', 'deep')] },
    { id: 'a', line: 'a', choices: [choice('a0', 'next'), choice('a1', 'b'), choice('a2', 'START')] },
    { id: 'b', line: 'b', choices: [choice('b0', 'next')] },
    { id: 'next', line: 'n', choices: [choice('n0', 'deep')] },
    { id: 'deep', line: 'd' },
  ])
  const far = findFarEdgeIds(nodes, edges)

  it('colonne suivante : lien ordinaire ; même colonne, renvoi, carte déjà atteinte plus haut : lointain', () => {
    expect(links(edges.filter((e) => far.has(e.id)))).toEqual(['a>b', 'a>START', 'next>deep'])
  })

  it('carte détachée qui mène dans l’histoire : seul son lien est lointain', () => {
    const graph = project([
      { id: 'lost', line: 'l', choices: [choice('l0', 'b')] },
      { id: 'START', line: 's', choices: [choice('s0', 'a')] },
      { id: 'a', line: 'a', choices: [choice('a0', 'b')] },
      { id: 'b', line: 'b', choices: [choice('b0', 'c')] },
      { id: 'c', line: 'c' },
    ])
    const ids = findFarEdgeIds(graph.nodes, graph.edges)
    expect(links(graph.edges.filter((e) => ids.has(e.id)))).toEqual(['lost>b'])
  })

  it('bouts rangés par port, les autres liens gardent leur référence', () => {
    const ends = new Map(gutterEnds(nodes, edges, far, (n) => n.id.toUpperCase()))
    const drawn = toGutterEdges(edges, ends)
    expect(drawn.filter((e) => e.type === 'gutter').map((e) => (e.data as { gutter: unknown }).gutter)).toEqual([
      { title: 'B', ports: ['choice:a1', 'choice:a2'], index: 0 },
      { title: 'START', ports: ['choice:a1', 'choice:a2'], index: 1 },
      { title: 'DEEP', ports: ['choice:n0'], index: 0 },
    ])
    edges.forEach((edge, index) => !far.has(edge.id) && expect(drawn[index]).toBe(edge))
  })

  it('un lien lointain n’annonce pas son issue sur la carte d’arrivée', () => {
    const edge = { id: 'e', source: 'x', target: 'y', sourceHandle: outcomePortId('k', 'success') } as Edge
    expect(incomingOutcomesByCard([edge], new Set()).get('y')).toEqual(['success'])
    expect(incomingOutcomesByCard([edge], new Set(['e'])).has('y')).toBe(false)
  })

  it('bouts trop proches : poussés l’un sous l’autre', () => {
    expect(spreadGutterLabels([10, 10, 12, 100], 18)).toEqual([10, 28, 46, 100])
  })
})

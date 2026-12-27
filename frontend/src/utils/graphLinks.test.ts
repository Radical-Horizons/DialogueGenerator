import type { Edge, Node } from 'reactflow'
import { describe, expect, it } from 'vitest'
import { linkNodes, outcomeHandleOfConnection, unlinkEdge, withDerivedEdgeColors } from './graphLinks'
import { NEXT_EDGE_COLOR } from './graphEdgeBuilders'

const dialogue = (id: string, data: Record<string, unknown> = {}): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, ...data },
})
const choicesOf = (node: Node) => node.data.choices as Array<Record<string, unknown>>

describe('outcomeHandleOfConnection', () => {
  it.each([
    ['test-critical-success', 'critical-success'],
    ['failure', 'failure'],
    ['choice', undefined],
    ['nextNode', undefined],
  ])('« %s » → %s', (type, handle) => {
    expect(outcomeHandleOfConnection(type)).toBe(handle)
  })
})

describe('linkNodes', () => {
  it('la suite remplace la précédente et garde les cartes que le lien ne touche pas', () => {
    const nodes = [dialogue('a', { nextNode: 'b' }), dialogue('b'), dialogue('c')]
    const edges: Edge[] = [
      { id: 'a->b', source: 'a', target: 'b' },
      { id: 'b->c', source: 'b', target: 'c' },
    ]
    const linked = linkNodes({ nodes, edges }, { sourceId: 'a', targetId: 'c', connectionType: 'nextNode' })!
    expect(linked.nodes[0].data.nextNode).toBe('c')
    expect(linked.nodes[1]).toBe(nodes[1])
    expect(linked.edges.map((e) => e.id)).toEqual(['b->c', 'a->c'])
    expect(linkNodes(linked, { sourceId: 'a', targetId: 'c', connectionType: 'nextNode' })).toBeNull()
  })

  it('réponse testée, ou lien vers une barre de test : le fil seul, jamais de cible directe', () => {
    const nodes = [dialogue('a', { choices: [{ text: 'T', test: 'Force:12' }, { text: 'U' }] }), dialogue('b')]
    const tested = linkNodes({ nodes, edges: [] }, { sourceId: 'a', targetId: 'b', choiceIndex: 0, connectionType: 'choice' })!
    const toBar = linkNodes(
      { nodes, edges: [] },
      { sourceId: 'a', targetId: 'test-node-a-choice-1', choiceIndex: 1, connectionType: 'choice' },
    )!
    for (const linked of [tested, toBar]) {
      expect(linked.edges).toHaveLength(1)
      expect(linked.nodes[0]).toBe(nodes[0])
    }
  })

  it('à id en double, seule la première réplique reçoit le lien', () => {
    const twin = dialogue('a', { line: 'jumelle', choices: [{ text: 'Autre' }] })
    const nodes = [dialogue('a', { choices: [{ text: 'Partir' }] }), twin, dialogue('b')]
    const linked = linkNodes({ nodes, edges: [] }, { sourceId: 'a', targetId: 'b', choiceIndex: 0, connectionType: 'choice' })!
    expect(choicesOf(linked.nodes[0])[0]).toEqual({ text: 'Partir', targetNode: 'b' })
    expect(linked.nodes[1]).toBe(twin)
  })
})

describe('unlinkEdge', () => {
  it('fil sans réplique au départ : il part seul', () => {
    const nodes = [dialogue('b')]
    const edge: Edge = { id: 'x', source: 'absente', target: 'b', data: { edgeType: 'choice', choiceIndex: 0 } }
    const { nodes: kept, edges } = unlinkEdge({ nodes, edges: [edge] }, edge)
    expect(kept).toBe(nodes)
    expect(edges).toEqual([])
  })

  it('fil d’une réponse qui n’est plus là : la réplique n’en reçoit aucune', () => {
    const nodes = [dialogue('a'), dialogue('b')]
    const edge: Edge = { id: 'x', source: 'a', target: 'b', data: { edgeType: 'choice', choiceIndex: 3 } }
    expect(unlinkEdge({ nodes, edges: [edge] }, edge)).toEqual({ nodes, edges: [] })
  })
})

describe('withDerivedEdgeColors', () => {
  it('ne recrée que les fils recolorés, et rien si tous ont leur couleur', () => {
    const edges: Edge[] = [
      { id: '1', source: 'a', target: 'b', label: 'Suivant' },
      { id: '2', source: 'a', target: 'c', data: { edgeType: 'default' } },
    ]
    const colored = withDerivedEdgeColors(edges)!
    expect(colored[0].style).toEqual({ stroke: NEXT_EDGE_COLOR })
    expect(colored[1]).toBe(edges[1])
    expect(withDerivedEdgeColors(colored)).toBeNull()
  })
})

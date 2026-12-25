import { describe, expect, it } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { selectGraphStructure } from './graphStructure'

const node = (id: string, line = '', type = 'dialogueNode'): Node => ({ id, type, position: { x: 0, y: 0 }, data: { line } })
const edge = (source: string, target: string, animated = false): Edge => ({ id: `${source}-${target}`, source, target, animated })

describe('selectGraphStructure', () => {
  it('même objet tant que ids, types et extrémités ne changent pas', () => {
    const before = selectGraphStructure({ nodes: [node('a'), node('b')], edges: [edge('a', 'b')] })
    const typed = selectGraphStructure({ nodes: [node('a', 'Bonsoir'), node('b')], edges: [edge('a', 'b')] })
    const moved = selectGraphStructure({
      nodes: [node('a'), { ...node('b'), position: { x: 40, y: 0 } }],
      edges: [edge('a', 'b', true)],
    })
    expect(typed).toBe(before)
    expect(moved).toBe(before)
  })

  it.each([
    ['un nœud ajouté', [node('a'), node('b'), node('c')], [edge('a', 'b')]],
    ['un nœud retiré', [node('a')], [edge('a', 'b')]],
    ['un type changé', [node('a'), node('b', '', 'endNode')], [edge('a', 'b')]],
    ['un lien délié', [node('a'), node('b')], []],
    ['un lien repointé', [node('a'), node('b')], [edge('b', 'a')]],
  ])('nouvel objet, à jour, après %s', (_label, nodes, edges) => {
    const before = selectGraphStructure({ nodes: [node('a'), node('b')], edges: [edge('a', 'b')] })
    const after = selectGraphStructure({ nodes, edges })
    expect(after).not.toBe(before)
    expect(after).toEqual({ nodes, edges })
  })
})

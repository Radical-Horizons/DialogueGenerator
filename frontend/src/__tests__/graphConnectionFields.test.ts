import { describe, expect, it } from 'vitest'
import type { Edge } from 'reactflow'
import { applyLinearNextNodeFromGraphEdges, pickTestConnectionField } from '../utils/graphConnectionFields'

describe('pickTestConnectionField', () => {
  it('la cible déjà posée l’emporte', () => {
    expect(pickTestConnectionField('node-a', '')).toBe('node-a')
    expect(pickTestConnectionField('node-a', 'node-b')).toBe('node-a')
  })
  it('vide ou blanche, elle laisse la place à l’autre', () => {
    expect(pickTestConnectionField('', 'node-b')).toBe('node-b')
    expect(pickTestConnectionField('   ', 'node-b')).toBe('node-b')
    expect(pickTestConnectionField(undefined, 'x')).toBe('x')
  })
  it('deux valeurs vides donnent une chaîne vide', () => {
    expect(pickTestConnectionField('', '')).toBe('')
    expect(pickTestConnectionField(undefined, undefined)).toBe('')
  })
})

describe('applyLinearNextNodeFromGraphEdges', () => {
  it('prefers edge with data.edgeType nextNode over legacy Suivant', () => {
    const merged = { id: 'START', choices: [], nextNode: 'MID' }
    const edges = [
      { id: 'a', source: 'START', target: 'MID', label: 'Suivant' },
      { id: 'b', source: 'START', target: 'END', data: { edgeType: 'nextNode' } },
    ] as Edge[]
    const out = applyLinearNextNodeFromGraphEdges('START', merged, edges)
    expect(out.nextNode).toBe('END')
  })

  it('does not override nextNode when node has choices', () => {
    const merged = { choices: [{ text: 'c', choiceId: '0' }], nextNode: 'KEEP' }
    const edges = [{ id: 'x', source: 'START', target: 'END', label: 'Suivant' }] as Edge[]
    const out = applyLinearNextNodeFromGraphEdges('START', merged, edges)
    expect(out.nextNode).toBe('KEEP')
  })
})

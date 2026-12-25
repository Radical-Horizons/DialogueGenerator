import { describe, it, expect } from 'vitest'
import type { Node } from 'reactflow'
import { listTargetPickerOptions } from '../utils/targetPickerOptions'

describe('listTargetPickerOptions', () => {
  const nodes: Node[] = [
    { id: 'A', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: 'Alpha' } },
    { id: 'test-node-X-choice-0', type: 'testNode', position: { x: 0, y: 0 }, data: {} },
    { id: 'END', type: 'endNode', position: { x: 0, y: 0 }, data: { id: 'END' } },
  ]

  it('ni barre de test, ni carte de fin', () => {
    expect(listTargetPickerOptions(nodes).map((o) => o.value)).toEqual(['A'])
  })

  it('nom de la carte, puis locuteur, début du texte et id', () => {
    const scene: Node[] = [
      { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { speaker: 'Grish', line: '*Il lève les yeux.* Vous voilà.' } },
      { id: 'node-b', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { title: 'Le marché', speaker: 'Korga', line: 'x'.repeat(200) } },
      { id: 'node-c', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} },
    ]
    expect(listTargetPickerOptions(scene)).toEqual([
      { value: 'node-b', label: 'Le marché', detail: `Korga · ${'x'.repeat(80)}… · node-b` },
      { value: 'node-c', label: 'node-c', detail: '' },
      { value: 'START', label: 'Ouverture', detail: 'Grish · Il lève les yeux. Vous voilà. · START' },
    ])
  })
})

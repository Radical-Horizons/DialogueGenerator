import { describe, expect, it } from 'vitest'
import type { Edge, Node } from 'reactflow'
import { calculateDagreLayout } from '../utils/dagreLayout'

const TOP_TO_BOTTOM = {
  direction: 'TB',
  nodeSpacing: { x: 120, y: 240 },
  nodeSize: () => ({ width: 280, height: 160 }),
} as const

function parentWithChildren(count: number): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [
    {
      id: 'parent',
      type: 'dialogueNode',
      position: { x: 140, y: 0 },
      data: { id: 'parent', line: 'Parent', choices: Array.from({ length: count }, () => ({})) },
    },
    ...Array.from({ length: count }, (_, index) => ({
      id: `child-${index}`,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: `child-${index}`, line: `Enfant ${index}` },
    })),
  ]
  const edges: Edge[] = Array.from({ length: count }, (_, index) => ({
    id: `e-${index}`,
    source: 'parent',
    target: `child-${index}`,
    type: 'smoothstep',
    data: { choiceIndex: index },
  }))
  return { nodes, edges }
}

describe('dagreLayout — pyramide', () => {
  it.each([2, 3, 4, 5, 8])('centre le parent au-dessus de ses %i enfants', (count) => {
    const { nodes, edges } = parentWithChildren(count)

    const layouted = calculateDagreLayout(nodes, edges, TOP_TO_BOTTOM)

    const parent = layouted.find((n) => n.id === 'parent')!
    const childXs = layouted.filter((n) => n.id !== 'parent').map((n) => n.position.x)
    const childrenCenter = (Math.min(...childXs) + Math.max(...childXs)) / 2
    expect(Math.abs(parent.position.x - childrenCenter)).toBeLessThanOrEqual(1)
  })

  it('garde le parent entre ses enfants quand une branche a sa propre descendance', () => {
    const { nodes, edges } = parentWithChildren(3)
    nodes.push({
      id: 'grandchild',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { id: 'grandchild' },
    })
    edges.push({ id: 'e-g', source: 'child-0', target: 'grandchild', type: 'smoothstep' })

    const layouted = calculateDagreLayout(nodes, edges, TOP_TO_BOTTOM)

    const parent = layouted.find((n) => n.id === 'parent')!
    const childXs = ['child-0', 'child-1', 'child-2'].map(
      (id) => layouted.find((n) => n.id === id)!.position.x
    )
    expect(parent.position.x).toBeGreaterThan(Math.min(...childXs))
    expect(parent.position.x).toBeLessThan(Math.max(...childXs))
  })
})

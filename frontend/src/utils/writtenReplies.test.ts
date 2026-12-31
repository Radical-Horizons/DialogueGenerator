import type { Node } from 'reactflow'
import { expect, it } from 'vitest'
import { selectWrittenReplyCount } from './writtenReplies'

const node = (type: string, line?: string): Node => ({ id: `${type}-${line}`, type, position: { x: 0, y: 0 }, data: { line } })

it('compte les répliques écrites : ni vide, ni barre de test, ni fin', () => {
  const nodes = [
    node('dialogueNode', 'Approchez.'),
    node('dialogueNode', '   '),
    node('dialogueNode'),
    node('testNode', 'Forcer la porte.'),
    node('endNode'),
  ]
  expect(selectWrittenReplyCount({ nodes })).toBe(1)
  expect(selectWrittenReplyCount({ nodes: [...nodes, node('dialogueNode', 'Partez.')] })).toBe(2)
  expect(selectWrittenReplyCount({ nodes: [] })).toBe(0)
})

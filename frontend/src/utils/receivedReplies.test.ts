import type { Edge, Node } from 'reactflow'
import { describe, expect, it } from 'vitest'
import { normalizeTestBars } from './graphNormalizers'
import { placeReplies, type ReceivedAnswer, type ReplyTarget, type SceneDisplay } from './receivedReplies'
import { estimateTextCardHeight } from './textCardLayout'

const card = (id: string, data: Record<string, unknown> = {}, x = 0): Node => ({
  id,
  type: 'dialogueNode',
  position: { x, y: 0 },
  data: { id, line: id, ...data },
})
const received = (id: string) => ({ id, line: `Reçue ${id}` })
const display: SceneDisplay = { layout: null, spacingMode: 'normal', technical: false }

function place(nodes: Node[], answer: ReceivedAnswer, target: Partial<ReplyTarget> = {}, edges: Edge[] = []) {
  const placed = placeReplies(
    { nodes, edges },
    answer,
    { parent: nodes[0], choiceIndex: null, allChoices: false, ...target },
    display,
    {},
  )
  const of = (id: string) => placed.nodes.find((n) => n.id === id)!
  return { ...placed, of, links: placed.edges.map(({ source, target: to }) => `${source}>${to}`) }
}

describe('placeReplies', () => {
  const choices = [{ choiceId: 'c0', text: 'Un' }, { choiceId: 'c1', text: 'Deux' }]

  it('une seule réplique attend d’être gardée ; plusieurs arrivent gardées', () => {
    const one = place([card('p')], { node: received('g') })
    expect(one.of('g').data.status).toBe('pending')
    const two = place([card('p', { choices })], { nodes: [received('g'), received('h')] }, { allChoices: true })
    expect([two.of('g').data.status, two.of('h').data.status]).toEqual(['accepted', 'accepted'])
    expect(two.nodeIds).toEqual(['g', 'h'])
  })

  it('lien proposé en double, ou déjà celui de la parente : un seul fil', () => {
    const link = { from: 'p', to: 'g', via_choice_index: 1, connection_type: 'choice' }
    const { links, of } = place(
      [card('p', { choices })],
      { node: received('g'), suggested_connections: [link, link] },
      { choiceIndex: 1 },
    )
    expect(links).toEqual(['p>g'])
    expect(of('p').data.choices.map((c: { targetNode?: string }) => c.targetNode)).toEqual([undefined, 'g'])
  })

  it('hors lot, une réplique que le serveur ne relie à aucune réponse n’entre pas', () => {
    const { nodeIds } = place(
      [card('p', { choices })],
      {
        nodes: [received('g'), received('h')],
        suggested_connections: [{ from: 'p', to: 'h', via_choice_index: 0, connection_type: 'choice' }],
      },
      { choiceIndex: 0 },
    )
    expect(nodeIds).toEqual(['h'])
  })

  it('jamais de lien d’une réplique vers elle-même', () => {
    const { links } = place([card('p')], {
      node: received('g'),
      suggested_connections: [{ from: 'g', to: 'g', connection_type: 'default' }],
    })
    expect(links).toEqual(['p>g'])
  })

  it('la réplique se glisse à la place de sa réponse, sous la carte de sa sœur', () => {
    const sister = card('a', { line: 'Une longue réplique. '.repeat(40) }, 600)
    const parent = card('p', { choices: [{ ...choices[0], targetNode: 'a' }, choices[1]] })
    // Un seul fil sortant dans `edges` : pas de disposition reprise, la place calculée reste.
    const { of } = place([parent, sister], { node: received('g') }, { choiceIndex: 1 })
    const parentMiddle = estimateTextCardHeight(parent) / 2
    expect(of('g').position.y).toBeGreaterThan(parentMiddle)
    expect(of('a').position).toEqual(sister.position)
  })

  it('issue d’un test : la disposition est reprise autour de la parente, qui ne bouge pas', () => {
    const tested = card('p', { choices: [{ choiceId: 'c0', text: 'Forcer', test: 'Force:12' }] }, 320)
    const { nodes, edges } = normalizeTestBars([tested], [])
    const { of, links } = place(
      nodes,
      {
        node: received('g'),
        suggested_connections: [{ from: 'test-node-p-choice-0', to: 'g', connection_type: 'test-success' }],
      },
      { choiceIndex: 0 },
      edges,
    )
    expect(links).toEqual(['p>test-node-p-choice-0', 'test-node-p-choice-0>g'])
    expect(of('p').position).toEqual(tested.position)
    expect(of('p').data.choices[0]).toMatchObject({ testSuccessNode: 'g' })
    expect(of('g').position.x).toBeGreaterThan(tested.position.x)
  })
})

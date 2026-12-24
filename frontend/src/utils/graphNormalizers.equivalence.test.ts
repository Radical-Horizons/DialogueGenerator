/**
 * `normalizeTestBars` lit des index au lieu de reparcourir le graphe pour chaque réponse testée.
 * Référence : l'écriture directe, qui passe tout le graphe à chaque réponse. Même résultat, ordre
 * compris, sur la scène de 500 répliques et sur des graphes aléatoires abîmés.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Edge, Node } from 'reactflow'
import { describe, expect, it, vi } from 'vitest'
import type { Choice } from '../schemas/nodeEditorSchema'
import { documentToGraph } from './documentToGraph'
import { normalizeTestBars } from './graphNormalizers'
import * as testNodeSync from './testNodeSync'

const { repositionTestNodesUnderDialogue, syncTestNodeFromChoice } = testNodeSync
type Layout = { nodes?: testNodeSync.StoredNodePositions } | null

function referenceNormalizeTestBars(nodes: Node[], edges: Edge[], layout?: Layout) {
  let currentEdges = [...edges]
  const kept = new Map<string, Node>()
  const updated = new Map<string, Node>()
  for (const node of nodes.filter((n) => n.type === 'dialogueNode')) {
    const choices = (node.data.choices || []) as Choice[]
    const updatedChoices = [...choices]
    let modified = false
    choices.forEach((choice, index) => {
      const barId = `test-node-${node.id}-choice-${index}`
      const existing = nodes.find((n) => n.id === barId) ?? null
      const synced = syncTestNodeFromChoice(
        choice, index, node.id, node, existing, currentEdges, nodes, choices,
      )
      if (synced.testNode) kept.set(barId, synced.testNode)
      currentEdges = synced.edges
      if (choice.test && choice.targetNode) {
        updatedChoices[index] = { ...choice, targetNode: undefined }
        modified = true
      }
    })
    repositionTestNodesUnderDialogue(node, choices, kept, layout?.nodes)
    if (modified) updated.set(node.id, { ...node, data: { ...node.data, choices: updatedChoices } })
  }
  const finalNodes = nodes.filter((n) => n.type !== 'testNode').map((n) => updated.get(n.id) || n)
  return { nodes: [...finalNodes, ...kept.values()], edges: currentEdges }
}

/** Générateur déterministe (mulberry32) : un graphe en échec se rejoue par sa graine. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const OUTCOMES = ['testCriticalFailureNode', 'testFailureNode', 'testSuccessNode', 'testCriticalSuccessNode']
const HANDLES = ['critical-failure', 'failure', 'success', 'critical-success']

function randomGraph(seed: number): { nodes: Node[]; edges: Edge[]; layout: Layout } {
  const rand = seeded(seed)
  const pick = <T,>(items: T[]): T => items[Math.floor(rand() * items.length)]
  const ids = Array.from({ length: 2 + Math.floor(rand() * 5) }, (_, i) => `N${i}`)
  const targets = [...ids, 'END', 'ABSENT']
  const nodes: Node[] = ids.map((id, i) => ({
    id,
    type: 'dialogueNode',
    position: { x: i * 100, y: i * 50 },
    data: {
      choices: Array.from({ length: Math.floor(rand() * 4) }, (_, c) => ({
        text: pick(['Oui', 'Non', '']),
        ...(rand() < 0.85 ? { choiceId: rand() < 0.15 ? 'c0' : `c${c}` } : {}),
        ...(rand() < 0.7 ? { test: pick(['Force+Combat:8', ' ', '']) } : {}),
        ...(rand() < 0.3 ? { targetNode: pick(targets) } : {}),
        ...Object.fromEntries(
          OUTCOMES.filter(() => rand() < 0.5).map((field) => [field, pick(targets)]),
        ),
      })),
    },
  }))
  const clean = referenceNormalizeTestBars(nodes, [])
  if (rand() < 0.2) return { ...clean, layout: null }
  // Dégâts : liens et nœuds retirés, doublés, déplacés, renommés.
  const edges = clean.edges.flatMap((edge) => {
    const roll = rand()
    if (roll < 0.1) return []
    if (roll < 0.17) return [edge, { ...edge }]
    if (roll < 0.24) return [{ ...edge, id: `${edge.id}-autre` }]
    if (roll < 0.31) return [{ ...edge, label: 'périmé' }]
    if (roll < 0.36) return [{ ...edge, sourceHandle: pick(HANDLES) }]
    if (roll < 0.41) return [{ ...edge, target: pick(targets) }]
    return [edge]
  })
  const damaged = clean.nodes.flatMap((node) =>
    node.type === 'testNode' && rand() < 0.15 ? [] : rand() < 0.04 ? [node, { ...node }] : [node],
  )
  if (rand() < 0.3) edges.reverse()
  const layout =
    rand() < 0.5
      ? { nodes: Object.fromEntries(damaged.filter(() => rand() < 0.8).map((n) => [n.id, n.position])) }
      : null
  return { nodes: damaged, edges, layout }
}

function perfScene(): { nodes: Node[]; edges: Edge[] } {
  const file = resolve(__dirname, '../../../e2e/fixtures/perf-graph-500.json')
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  return documentToGraph(raw.document ?? raw, null)
}

describe('normalizeTestBars', () => {
  it('rend le même graphe que la référence sur la scène de 500 répliques', () => {
    const { nodes, edges } = perfScene()
    const result = normalizeTestBars(nodes, edges)
    expect(nodes.some((node) => node.type === 'testNode')).toBe(true)
    expect(result).toEqual(referenceNormalizeTestBars(nodes, edges))
  })

  it('rend le même graphe que la référence sur 3 000 graphes aléatoires abîmés', () => {
    for (let seed = 1; seed <= 3000; seed += 1) {
      const { nodes, edges, layout } = randomGraph(seed)
      const actual = JSON.stringify(normalizeTestBars(nodes, edges, layout))
      const expected = JSON.stringify(referenceNormalizeTestBars(nodes, edges, layout))
      if (actual !== expected) expect.fail(`graphe ${seed} : résultat différent de la référence`)
    }
  })

  it('ne passe jamais tout le graphe pour une barre déjà à jour', () => {
    const { nodes, edges } = perfScene()
    const inSync = normalizeTestBars(nodes, edges)
    const sync = vi.spyOn(testNodeSync, 'syncTestNodeFromChoice')
    normalizeTestBars(inSync.nodes, inSync.edges)
    const sizes = sync.mock.calls.map((call) => call[5].length)
    sync.mockRestore()
    expect(sizes.length).toBeGreaterThan(1000)
    expect(Math.max(...sizes)).toBeLessThan(20)
  })
})

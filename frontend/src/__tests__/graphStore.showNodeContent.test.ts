/**
 * Story 20.11 (lot C) : `showNodeContent` affiche une option dans le nœud. Une option à réponses
 * posée sur une réplique qui avait une suite écrite retire cette suite du document aussi, sinon
 * l'enregistrement garde `nextNode` à côté des réponses.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'Test', filename: 'test.json' } }),
}))

const state = () => useGraphStore.getState()
const docNodeOf = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown>> }).nodes.find((n) => n.id === id)!

beforeEach(() => {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      { id: 'd1', speaker: 'PNJ', line: 'Bonjour', nextNode: 'd2' },
      { id: 'd2', speaker: 'PNJ', line: 'Suite' },
    ],
  }
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const { nodes, edges } = documentToGraph(document, layout as { nodes?: Record<string, { x: number; y: number }> })
  state().resetGraph()
  useGraphStore.setState({ nodes, edges, document, layout, undoStack: [], redoStack: [], hasUnsavedChanges: false })
})

describe('showNodeContent', () => {
  it('une option à réponses retire la suite écrite du document, sans étape d’undo', () => {
    state().showNodeContent('d1', {
      title: 'Option',
      line: 'Autre ouverture',
      choices: [{ choiceId: 'choice_d1_0', text: 'Partir', targetNode: 'END' }],
    })

    const docNode = docNodeOf('d1')
    expect(docNode.line).toBe('Autre ouverture')
    expect(docNode).not.toHaveProperty('nextNode')
    expect(docNode.choices).toEqual([{ choiceId: 'choice_d1_0', text: 'Partir', targetNode: 'END' }])
    expect(state().nodes.find((n) => n.id === 'd1')?.data).not.toHaveProperty('nextNode')
    expect(state().edges.some((e) => e.source === 'd1' && e.target === 'd2')).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })

  it('une option sans réponse garde la suite écrite', () => {
    state().showNodeContent('d1', { title: '', line: 'Autre ouverture', choices: [] })

    expect(docNodeOf('d1').nextNode).toBe('d2')
  })

  it('garde la taille mesurée des cartes : aucune n’est masquée le temps d’une mesure', () => {
    useGraphStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, width: 360, height: 150 })) }))

    state().showNodeContent('d1', { title: '', line: 'Autre ouverture', choices: [] })

    expect(state().nodes.map((n) => [n.width, n.height])).toEqual(state().nodes.map(() => [360, 150]))
  })
})

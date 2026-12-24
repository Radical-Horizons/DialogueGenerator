/**
 * Story 20.14 : « Délier » d'un diagnostic. Une cible absente n'a pas d'arête : le champ du
 * document se vide en une étape d'undo, et l'erreur part au recalcul suivant.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'
import { computeSceneDiagnostics } from '../utils/sceneDiagnostics'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))

function load() {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'START',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'c-reliee', text: '', targetNode: 'node-b' },
          { choiceId: 'c-perdue', text: 'Partir', targetNode: 'node-absente' },
          {
            choiceId: 'c-test',
            text: 'Forcer',
            test: 'Force+Athlétisme:12',
            testSuccessNode: 'node-b',
            testFailureNode: 'node-absente',
          },
        ],
      },
      { id: 'node-b', speaker: 'PNJ', line: 'Bien', nextNode: 'node-absente' },
    ],
  }
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({ nodes, edges, document, layout, undoStack: [], redoStack: [], hasUnsavedChanges: false })
}

const state = () => useGraphStore.getState()
const docNode = (id: string) =>
  (state().document as { nodes: Array<Record<string, unknown> & { id: string }> }).nodes.find((n) => n.id === id)!
const docChoice = (key: string) =>
  ((docNode('START').choices ?? []) as Array<Record<string, unknown>>).find((c) => c.choiceId === key)!
const errorIds = () => computeSceneDiagnostics((state().document as { nodes: unknown }).nodes).errors.map((d) => d.id)

describe('graphStore — unlinkChoiceTarget (story 20.14)', () => {
  beforeEach(load)

  it('réponse vide reliée : la cible passe à END (SUITE À ÉCRIRE), une étape d’undo, l’erreur part', () => {
    expect(errorIds()).toContain('empty-linked-choice|START|c-reliee')
    expect(state().unlinkChoiceTarget('START', 'c-reliee', 'targetNode')).toBe(true)
    expect(docChoice('c-reliee').targetNode).toBe('END')
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)
    expect(errorIds()).not.toContain('empty-linked-choice|START|c-reliee')

    state().undo()
    expect(docChoice('c-reliee').targetNode).toBe('node-b')
  })

  it('cible introuvable d’une réponse et d’une issue : vidées, le reste de la réponse intact', () => {
    expect(state().unlinkChoiceTarget('START', 'c-perdue', ['targetNode'])).toBe(true)
    expect(docChoice('c-perdue')).toMatchObject({ text: 'Partir', targetNode: 'END' })

    expect(state().unlinkChoiceTarget('START', 'c-test', 'testFailureNode')).toBe(true)
    expect(docChoice('c-test').testFailureNode).toBeUndefined()
    expect(docChoice('c-test')).toMatchObject({ test: 'Force+Athlétisme:12', testSuccessNode: 'node-b' })
    expect(state().undoStack).toHaveLength(2)
    expect(errorIds().filter((id) => id.startsWith('missing-target|START'))).toEqual([])
  })

  it('suite directe introuvable : `nextNode` retiré', () => {
    expect(state().unlinkChoiceTarget('node-b', null, 'nextNode')).toBe(true)
    expect(docNode('node-b').nextNode).toBeUndefined()
    expect(errorIds()).not.toContain('missing-target|node-b|-|nextNode')
  })

  // « Délier » d'un lien valide (menu de la réponse, fil du graphe) : la cible existe et a une arête.
  describe('lien valide', () => {
    const targets = () => state().edges.map((edge) => [edge.source, edge.target])
    const linked = (target: string) => targets().filter(([, to]) => to === target).length

    it('réponse : même état qu’une réponse jamais reliée, l’arête part, la cible reste', () => {
      state().addChoice('node-b')
      const neverLinked = (docNode('node-b').choices as Array<Record<string, unknown>>).at(-1)!
      load()
      const before = linked('node-b')
      expect(state().unlinkChoiceTarget('START', 'c-reliee', 'targetNode')).toBe(true)
      expect(docChoice('c-reliee')).toEqual({ choiceId: 'c-reliee', text: '', targetNode: 'END' })
      expect(Object.keys(docChoice('c-reliee')).sort()).toEqual(Object.keys(neverLinked).sort())
      expect(linked('node-b')).toBe(before - 1)
      expect(docNode('node-b')).toMatchObject({ line: 'Bien' })
      expect(state().undoStack).toHaveLength(1)

      state().undo()
      expect(docChoice('c-reliee').targetNode).toBe('node-b')
      expect(linked('node-b')).toBe(before)
    })

    it('issue d’un test : son champ et son arête partent, les autres issues restent', () => {
      const before = linked('node-b')
      expect(state().unlinkChoiceTarget('START', 'c-test', 'testSuccessNode')).toBe(true)
      expect(docChoice('c-test')).not.toHaveProperty('testSuccessNode')
      expect(docChoice('c-test')).toMatchObject({ test: 'Force+Athlétisme:12', testFailureNode: 'node-absente' })
      expect(linked('node-b')).toBe(before - 1)
      state().undo()
      expect(docChoice('c-test').testSuccessNode).toBe('node-b')
      expect(linked('node-b')).toBe(before)
    })

    it('suite d’une réplique sans réponse : `nextNode` et son arête partent', () => {
      state().connectNodes('node-b', 'START', undefined, 'nextNode')
      expect(targets()).toContainEqual(['node-b', 'START'])
      expect(state().unlinkChoiceTarget('node-b', null, 'nextNode')).toBe(true)
      expect(docNode('node-b')).not.toHaveProperty('nextNode')
      expect(targets()).not.toContainEqual(['node-b', 'START'])
      state().undo()
      expect(docNode('node-b').nextNode).toBe('START')
      expect(targets()).toContainEqual(['node-b', 'START'])
    })
  })

  it('rien à délier : aucune étape d’undo', () => {
    state().unlinkChoiceTarget('START', 'c-perdue', 'targetNode')
    expect(state().unlinkChoiceTarget('START', 'c-perdue', 'targetNode')).toBe(false)
    expect(state().unlinkChoiceTarget('START', 'inconnue', 'targetNode')).toBe(false)
    expect(state().undoStack).toHaveLength(1)
  })
})

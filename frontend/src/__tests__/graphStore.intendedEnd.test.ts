/**
 * Story 20.8 lot B : la fin voulue d'une réponse. Poser et retirer sont une étape d'undo chacun,
 * la cible reste `END`, une réponse à test ou déjà suivie la refuse, et relier la réponse
 * l'efface. Le document du store et le graphe la portent tous deux.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph, graphToDocument } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))

function load() {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      {
        id: 'd1',
        speaker: 'PNJ',
        line: 'Bonjour',
        choices: [
          { choiceId: 'c0', text: 'Partir' },
          { choiceId: 'c1', text: 'Forcer', test: 'Force:12' },
          { choiceId: 'c2', text: 'Rester', targetNode: 'd2' },
          { choiceId: 'c3', text: 'Fuir', targetNode: 'END' },
        ],
      },
      { id: 'd2', speaker: 'PNJ', line: 'Bien' },
    ],
  }
  const layout = toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const projected = documentToGraph(document, layout as never)
  const { nodes, edges } = normalizeTestBars(projected.nodes, projected.edges, layout as never)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document,
    layout,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })
}

const state = () => useGraphStore.getState()
const choice = (key: string) =>
  ((state().nodes.find((n) => n.id === 'd1')?.data.choices ?? []) as Array<Record<string, unknown>>).find(
    (c) => c.choiceId === key
  )!
const docChoice = (key: string) =>
  (
    (state().document as { nodes: Array<{ id: string; choices?: Array<Record<string, unknown>> }> }).nodes.find(
      (n) => n.id === 'd1'
    )!.choices ?? []
  ).find((c) => c.choiceId === key)!

describe('graphStore — fin voulue (story 20.8 lot B)', () => {
  beforeEach(load)

  it('poser : `intendedEnd` et `targetNode: END`, au graphe et au document, une étape d’undo', () => {
    expect(state().setChoiceIntendedEnd('d1', 'c0', true)).toBe(true)
    expect(choice('c0')).toMatchObject({ intendedEnd: true, targetNode: 'END' })
    expect(docChoice('c0')).toMatchObject({ intendedEnd: true, targetNode: 'END' })
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)

    state().undo()
    expect(choice('c0').intendedEnd).toBeUndefined()
    expect(docChoice('c0').intendedEnd).toBeUndefined()
    state().redo()
    expect(choice('c0').intendedEnd).toBe(true)
  })

  it('retirer : la marque part, `END` reste (une fin par défaut, à écrire)', () => {
    state().setChoiceIntendedEnd('d1', 'c3', true)
    expect(state().setChoiceIntendedEnd('d1', 'c3', false)).toBe(true)
    expect(choice('c3').intendedEnd).toBeUndefined()
    expect(choice('c3').targetNode).toBe('END')
    expect(state().undoStack).toHaveLength(2)
  })

  it('refusée sur une réponse à test ou déjà suivie, et sans effet si rien ne change', () => {
    expect(state().setChoiceIntendedEnd('d1', 'c1', true)).toBe(false)
    expect(state().setChoiceIntendedEnd('d1', 'c2', true)).toBe(false)
    expect(state().setChoiceIntendedEnd('d1', 'c0', false)).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })

  it('relier la réponse retire la fin voulue', () => {
    state().setChoiceIntendedEnd('d1', 'c0', true)
    state().connectNodes('d1', 'd2', 0, 'choice')
    expect(choice('c0')).toMatchObject({ targetNode: 'd2' })
    expect(choice('c0').intendedEnd).toBeUndefined()
  })

  it('le document projeté depuis le graphe garde la marque (un enregistrement la conserve)', () => {
    state().setChoiceIntendedEnd('d1', 'c0', true)
    const doc = graphToDocument(state().nodes, state().edges) as {
      nodes: Array<{ id: string; choices?: Array<Record<string, unknown>> }>
    }
    const saved = doc.nodes.find((n) => n.id === 'd1')!.choices!.find((c) => c.choiceId === 'c0')!
    expect(saved).toMatchObject({ intendedEnd: true, targetNode: 'END' })
  })
})

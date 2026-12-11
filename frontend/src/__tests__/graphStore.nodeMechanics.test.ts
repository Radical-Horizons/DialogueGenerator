/**
 * Story 20.9 lot B : `updateNodeMechanics`, l'écriture de la condition d'entrée et du flag posé de
 * la réplique depuis le popover « Mécaniques de la réplique ». Une étape d'undo par rafale sur un
 * champ ; un flag hors format Unity ne s'écrit pas ; vidé, `consequences` part (sa description
 * gardée tant qu'un flag reste) ; une condition vide est retirée.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph, graphToDocument } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn().mockResolvedValue({ nodes: [], edges: [], metadata: { title: 'T', filename: 't.json' } }),
}))

const condition = {
  combinator: 'AND',
  items: [{ kind: 'flag_bool', flagId: 'MET_GRISH', equals: true }],
}

function load(extra: Record<string, unknown> = {}) {
  const document = {
    schemaVersion: '1.1.0',
    nodes: [
      { id: 'd1', speaker: 'PNJ', line: 'Bonjour', nextNode: 'd2', ...extra },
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
    lastFieldEdit: null,
  } as never)
}

const state = () => useGraphStore.getState()
const data = () => state().nodes.find((n) => n.id === 'd1')!.data as Record<string, unknown>
const docNode = () =>
  (state().document as { nodes: Array<Record<string, unknown>> }).nodes.find((n) => n.id === 'd1')!

describe('graphStore — mécaniques de la réplique (story 20.9 lot B)', () => {
  beforeEach(() => load())

  it('flag « MET_GRISH » : écrit au graphe et au document, une étape d’undo, rien d’autre ne bouge', () => {
    const before = { ...docNode() }
    expect(state().updateNodeMechanics('d1', 'consequences', 'MET_GRISH')).toBe(true)
    expect(data().consequences).toEqual({ flag: 'MET_GRISH' })
    expect(docNode()).toEqual({ ...before, consequences: { flag: 'MET_GRISH' } })
    expect(state().undoStack).toHaveLength(1)
    expect(state().hasUnsavedChanges).toBe(true)
    // La reconstruction du document depuis le graphe garde aussi le flag.
    const rebuilt = graphToDocument(state().nodes, state().edges).nodes.find((n) => n.id === 'd1')!
    expect(rebuilt.consequences).toEqual({ flag: 'MET_GRISH' })
  })

  it('frappes successives du flag : une seule étape d’undo, undo rend l’état d’avant', () => {
    state().updateNodeMechanics('d1', 'consequences', 'M')
    state().updateNodeMechanics('d1', 'consequences', 'ME')
    state().updateNodeMechanics('d1', 'consequences', 'MET')
    expect(state().undoStack).toHaveLength(1)
    state().undo()
    expect(data().consequences).toBeUndefined()
    expect(docNode().consequences).toBeUndefined()
  })

  it('« 1ER », « met » ou « A-B » : refusés, store inchangé', () => {
    load({ consequences: { flag: 'A' } })
    for (const invalid of ['1ER', 'met', 'A-B', '_A']) {
      expect(state().updateNodeMechanics('d1', 'consequences', invalid)).toBe(false)
    }
    expect(data().consequences).toEqual({ flag: 'A' })
    expect(state().undoStack).toHaveLength(0)
  })

  it('changer le flag garde la description ; le vider retire `consequences`', () => {
    load({ consequences: { flag: 'A', description: 'd' } })
    state().updateNodeMechanics('d1', 'consequences', 'B')
    expect(docNode().consequences).toEqual({ flag: 'B', description: 'd' })
    state().updateNodeMechanics('d1', 'consequences', '')
    expect(docNode()).not.toHaveProperty('consequences')
    expect(data()).not.toHaveProperty('consequences')
  })

  it('même flag = aucun changement', () => {
    load({ consequences: { flag: 'A' } })
    expect(state().updateNodeMechanics('d1', 'consequences', ' A ')).toBe(false)
    expect(state().hasUnsavedChanges).toBe(false)
  })

  it('condition d’entrée : écrite, puis retirée quand elle est vidée', () => {
    expect(state().updateNodeMechanics('d1', 'visibilityConditions', condition)).toBe(true)
    expect(docNode().visibilityConditions).toEqual(condition)
    expect(data().visibilityConditions).toEqual(condition)
    expect(state().updateNodeMechanics('d1', 'visibilityConditions', { combinator: 'AND', items: [] })).toBe(true)
    expect(docNode()).not.toHaveProperty('visibilityConditions')
    expect(data()).not.toHaveProperty('visibilityConditions')
  })

  it('les deux champs ne se fondent pas : deux étapes d’undo', () => {
    state().updateNodeMechanics('d1', 'consequences', 'A')
    state().updateNodeMechanics('d1', 'visibilityConditions', condition)
    expect(state().undoStack).toHaveLength(2)
  })

  it('nœud absent : false', () => {
    expect(state().updateNodeMechanics('nope', 'consequences', 'A')).toBe(false)
  })
})

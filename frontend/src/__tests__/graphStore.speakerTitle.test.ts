/**
 * Story 18.7 : écrire le locuteur ou le titre ne change que ce champ. En scène, la frappe patche le
 * nœud sans reprojeter le document ; le résultat doit être celui d'une reprojection.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commitNodeText } from '../components/scene/nodeTextField'
import { useGraphStore } from '../store/graphStore'
import { documentToGraph } from '../utils/documentToGraph'
import { normalizeTestBars } from '../utils/graphNormalizers'
import { toTextCardsWorkingLayout } from '../utils/syncDocLayout'

/** `direct` : store sans document (graphe jamais enregistré). */
type Mode = 'scene' | 'direct'
type Field = 'speaker' | 'title'

function makeDocument() {
  return {
    schemaVersion: '1.1.0',
    title: 'La forge',
    nodes: [
      {
        id: 'd1',
        stableID: 'stable-1',
        speaker: 'Grish',
        title: 'Accueil',
        displayName: 'Accueil froid',
        line: 'Bonjour',
        consequences: { flag: 'FORGE_VUE' },
        choices: [
          { choiceId: 'c1', text: 'Partir', targetNode: 'd2' },
          { choiceId: 'c2', text: 'Forcer', test: 'Force:12', testSuccessNode: 'd2' },
        ],
      },
      { id: 'd2', speaker: 'Korga', line: 'Adieu', nextNode: 'd3' },
      { id: 'd3', line: 'Fin' },
    ],
  }
}

function project(document: ReturnType<typeof makeDocument>, layout: Record<string, unknown> | null) {
  const projected = documentToGraph(document, layout as never)
  return normalizeTestBars(projected.nodes, projected.edges, layout as never)
}

function load(mode: Mode) {
  const document = makeDocument()
  const layout = mode === 'direct' ? null : toTextCardsWorkingLayout({ nodes: {}, nodesLR: {} })
  const { nodes, edges } = project(document, layout)
  useGraphStore.getState().resetGraph()
  useGraphStore.setState({
    nodes,
    edges,
    document: mode === 'direct' ? null : document,
    layout,
    undoStack: [],
    redoStack: [],
    hasUnsavedChanges: false,
  })
}

const state = () => useGraphStore.getState()
const dataOf = (id: string) => state().nodes.find((n) => n.id === id)!.data as Record<string, unknown>
const docNode = (id: string) =>
  (state().document as { nodes: Record<string, unknown>[] }).nodes.find((n) => n.id === id)!

const linkIds = () => state().edges.map((e) => `${e.id}|${e.source}|${e.target}`).sort()

let now = 0
function type(nodeId: string, field: Field, text: string) {
  for (let i = 1; i <= text.length; i++) {
    commitNodeText(nodeId, field, text.slice(0, i))
    now += 100
  }
}

describe('locuteur et titre écrits dans la scène (story 18.7)', () => {
  beforeEach(() => {
    now = 3_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const cases = (['scene', 'direct'] as Mode[]).flatMap((mode) =>
    (['speaker', 'title'] as Field[]).map((field) => ({ mode, field }))
  )

  it.each(cases)('$mode / $field : seul le champ change, une étape d’undo', ({ mode, field }) => {
    load(mode)
    const before = structuredClone(dataOf('d1'))
    const others = structuredClone(state().nodes.filter((n) => n.id !== 'd1').map((n) => [n.id, n.data]))
    const links = linkIds()

    type('d1', field, 'Nouveau texte')

    expect(dataOf('d1')).toEqual({ ...before, [field]: 'Nouveau texte' })
    expect(state().nodes.filter((n) => n.id !== 'd1').map((n) => [n.id, n.data])).toEqual(others)
    expect(linkIds()).toEqual(links)
    if (mode !== 'direct') {
      expect(docNode('d1')).toEqual({ ...makeDocument().nodes[0], [field]: 'Nouveau texte' })
      expect(state().document).toMatchObject({ title: 'La forge' })
    }
    expect(state().hasUnsavedChanges).toBe(true)
    expect(state().undoStack).toHaveLength(1)
    state().undo()
    expect(dataOf('d1')[field]).toBe(before[field])
  })

  it.each(['speaker', 'title'] as Field[])('scène / %s : même graphe qu’une reprojection du document', (field) => {
    load('scene')
    type('d1', field, 'Uresaïr')
    type('d3', field, 'Ajouté')
    const reprojected = project(state().document as ReturnType<typeof makeDocument>, state().layout as never)
    expect(state().nodes.map((n) => [n.id, n.data])).toEqual(reprojected.nodes.map((n) => [n.id, n.data]))
    expect(state().edges.map((e) => [e.id, e.label])).toEqual(reprojected.edges.map((e) => [e.id, e.label]))
  })

  it('scène : les autres nœuds et les arêtes gardent leur référence pendant la frappe', () => {
    load('scene')
    const d2 = state().nodes.find((n) => n.id === 'd2')
    const { edges } = state()
    type('d1', 'title', 'Le pacte')
    expect(state().nodes.find((n) => n.id === 'd2')).toBe(d2)
    expect(state().edges).toBe(edges)
  })

  it('locuteur puis titre, sans pause : deux étapes d’undo', () => {
    load('scene')
    type('d1', 'speaker', 'Uresaïr')
    type('d1', 'title', 'Le pacte')
    expect(state().undoStack).toHaveLength(2)
    state().undo()
    expect(dataOf('d1')).toMatchObject({ speaker: 'Uresaïr', title: 'Accueil' })
    state().undo()
    expect(dataOf('d1')).toMatchObject({ speaker: 'Grish', title: 'Accueil' })
  })

  it('valeur identique, ou nœud absent : rien ne s’écrit', () => {
    load('scene')
    commitNodeText('d1', 'title', 'Accueil')
    commitNodeText('absent', 'title', 'X')
    expect(state().hasUnsavedChanges).toBe(false)
    expect(state().undoStack).toHaveLength(0)
  })
})

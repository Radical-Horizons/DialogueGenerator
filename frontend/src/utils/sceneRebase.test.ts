import { beforeEach, describe, expect, it } from 'vitest'
import voknir from '../../../tests/fixtures/unity_dialogues/inputs/voknir-atelier-cartographe.json'
import { useGraphStore } from '../store/graphStore'
import { cloneJson } from './cloneJson'
import { buildSavePayload } from './graphSavePayload'
import { hasRemoteText, mergeScene, remoteChanges } from './sceneMerge'
import { mergeablePayload, mergeableStored, rebaseOpenScene } from './sceneRebase'
import { projectStoredDialogue, storedLayoutAsPersisted } from './storedDialogueProjection'

type Reply = { id: string; line?: string; choices?: Array<Record<string, unknown>> }

const TESTED: Reply = {
  id: 'TESTED',
  line: 'Tente ta chance.',
  choices: [
    { choiceId: 'c0', text: 'Forcer', test: 'Force+Athlétisme:8', testSuccessNode: 'WON', testFailureNode: 'LOST' },
    { choiceId: 'c1', text: 'Renoncer', targetNode: 'END', intendedEnd: true },
  ],
}
const DOCUMENT = {
  schemaVersion: '1.1.0',
  title: 'Voknir',
  dialogueFlags: [{ flagId: 'MET', type: 'bool', initialValue: false }],
  nodes: [
    ...(voknir as unknown as { nodes: Reply[] }).nodes,
    TESTED,
    { id: 'WON', line: 'Gagné.' },
    { id: 'LOST', line: 'Perdu.' },
  ],
}

const state = () => useGraphStore.getState()

function load(document: Record<string, unknown>) {
  const { nodes, edges, layout } = projectStoredDialogue(cloneJson(document), {}, state().layoutSpacingMode)
  state().applyLoadResult({
    nodes,
    edges,
    document,
    layout,
    metadata: { title: '', node_count: nodes.length, edge_count: edges.length },
    documentId: 'voknir',
    documentRevision: 1,
    layoutRevision: 1,
    acknowledgedLayout: null,
    acknowledgedScene: null,
    scene: null,
    canEditDocument: true,
    canDeleteDocument: false,
    isDocumentOwner: false,
    loadSeq: state().activeLoadSeq,
  })
}

const stored = (document: Record<string, unknown>) =>
  mergeableStored({ document, scene: null, layout: storedLayoutAsPersisted({}) })

beforeEach(() => {
  state().resetGraph()
  load(DOCUMENT)
})

describe('sceneRebase', () => {
  it('ouvrir puis enregistrer sans rien écrire n’est une modification d’aucun côté', () => {
    const payload = buildSavePayload(state())
    expect(hasRemoteText(remoteChanges(stored(DOCUMENT), mergeablePayload(payload)))).toBe(false)
    expect(hasRemoteText(remoteChanges(stored(payload.document), stored(DOCUMENT)))).toBe(false)
  })

  it('la scène ouverte suit l’autre version : issues de test, barre, liens et flags', () => {
    const elsewhere = cloneJson(DOCUMENT)
    const tested = elsewhere.nodes.find(({ id }) => id === 'TESTED')!
    tested.choices![0].testSuccessNode = 'LOST'
    tested.choices![1].text = 'Partir'
    elsewhere.dialogueFlags.push({ flagId: 'LEFT', type: 'bool', initialValue: true })
    const untouched = state().nodes.find(({ id }) => id === 'WON')

    const remote = remoteChanges(stored(DOCUMENT), stored(elsewhere))
    const { graph, merged, report } = rebaseOpenScene(state(), remote)

    expect(report).toEqual({ collided: [], collidedHeader: [], restored: [] })
    expect(graph.nodes.map(({ id }) => id)).toEqual(state().nodes.map(({ id }) => id))
    expect(graph.nodes.find(({ id }) => id === 'WON')).toBe(untouched)
    const bar = graph.nodes.find(({ id }) => id === 'test-node-TESTED-choice-0')
    expect(bar?.data.successNode).toBe('LOST')
    expect(graph.edges.filter(({ source }) => source === bar?.id).map(({ target }) => target)).toEqual(['LOST', 'LOST'])
    expect(merged.flags.map(({ flagId }) => flagId)).toEqual(['MET', 'LEFT'])
    const changed = graph.nodes.filter((node, index) => node !== state().nodes[index]).map(({ id }) => id)
    expect(changed).toEqual(['TESTED', 'test-node-TESTED-choice-0'])
  })

  it('les changements réduits donnent la même fusion que les scènes entières', () => {
    const ours = mergeablePayload(buildSavePayload(state()))
    const mine = {
      ...ours,
      nodes: ours.nodes.slice(2).map((node, index) => (index === 3 ? { ...node, line: 'Ici.' } : node)),
    }
    const before = stored(DOCUMENT)
    const after = {
      ...before,
      nodes: before.nodes
        .filter((_, index) => index !== 8)
        .map((node, index) => (index % 5 === 0 ? { ...node, line: `Ailleurs ${index}.` } : node)),
    }
    expect(mergeScene(mine, remoteChanges(before, after))).toEqual(mergeScene(mine, { before, after, order: after.nodes.map(({ id }) => id as string) }))
  })
})

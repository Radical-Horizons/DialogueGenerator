/**
 * Pose d'un lot de sélection (FR88) face à une scène qui a changé (story 10.5) : une seule version
 * « Avant un lot », la réponse retrouvée par sa clé, et un texte sans place gardé au lieu d'être perdu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { Node } from 'reactflow'
import * as graphAPI from '../api/graph'
import * as documentsAPI from '../api/documents'
import { useBatchGenerateFromNodes } from '../hooks/useBatchGenerateFromNodes'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { useReceivedTextsStore } from '../store/receivedTexts'
import { choiceKeysOfNode, keepUnplacedNodes, placeBatchResult } from '../store/utils/batchPlacement'
import { noteGraphEditorMounted, noteGraphEditorUnmounted } from '../store/utils/dialogueOrigin'

vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  generateNode: vi.fn(),
  detectContextDropping: vi.fn(),
}))
vi.mock('../api/documents', () => ({
  getDocument: vi.fn(),
  getLayout: vi.fn(),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
  putDocumentKeepalive: vi.fn().mockResolvedValue(null),
  putLayoutKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../components/shared/Toast', () => ({ toastManager: { show: vi.fn() } }))

const choice = (choiceId: string, targetNode = 'END') => ({ choiceId, text: choiceId, targetNode })
const reply = (id: string, choices: unknown[]): Node => ({
  id,
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: { id, speaker: 'Grish', line: id, choices },
})

function open(nodes: Node[]): void {
  useGraphStore.setState({
    documentId: 'dette',
    documentPersisted: true,
    canEditDocument: true,
    nodes,
    edges: [],
    document: { schemaVersion: '1.1.0', title: 'La dette', nodes: nodes.map((node) => node.data) } as never,
    pendingVersionOrigins: {},
    hasUnsavedChanges: false,
  })
}

const result = (id: string, rank: number) => ({
  nodes: [{ id, speaker: 'Grish', line: `Texte ${id}`, choices: [] }],
  suggested_connections: [{ from: 'P', to: id, via_choice_index: rank, connection_type: 'choice' }],
})

describe('pose d’un lot de sélection', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    localStorage.clear()
    useReceivedTextsStore.setState({ texts: [] })
    vi.mocked(graphAPI.generateNode).mockReset()
  })

  it('réponse déplacée : retrouvée par sa clé ; reliée ou partie : texte sans place', () => {
    open([reply('P', [choice('a'), choice('b')])])
    const keys = choiceKeysOfNode('P')
    open([reply('P', [choice('b')])])
    const moved = placeBatchResult('P', keys, result('n1', 1) as never)
    expect(moved.placed.suggested_connections[0].via_choice_index).toBe(0)
    expect(moved.unplaced).toEqual([])

    const gone = placeBatchResult('P', keys, result('n2', 0) as never)
    expect(gone.placed.nodes).toEqual([])
    expect(gone.unplaced.map((node) => node.id)).toEqual(['n2'])

    open([reply('P', [choice('a'), choice('b', 'AUTRE')]), reply('AUTRE', [])])
    expect(placeBatchResult('P', keys, result('n3', 1) as never).unplaced).toHaveLength(1)
    open([])
    expect(placeBatchResult('P', keys, result('n4', 1) as never)).toMatchObject({ reason: 'gone' })
  })

  it('un texte sans place reste lisible, sans coût inventé', () => {
    keepUnplacedNodes('dette', result('n1', 0).nodes as never, 'gone')
    expect(useReceivedTextsStore.getState().texts).toMatchObject([{ line: 'Texte n1', reason: 'gone', costUsd: null }])
  })

  it('lot de trois : une seule version, gardée avant la première pose', async () => {
    open(['P1', 'P2', 'P3'].map((id) => reply(id, [choice(`${id}-a`)])))
    let created = 0
    vi.mocked(graphAPI.generateNode).mockImplementation(async (request) => {
      const id = `g${++created}`
      const parent = (request as { parent_node_id: string }).parent_node_id
      return {
        node: { id, speaker: 'Grish', line: id, choices: [] },
        nodes: null,
        suggested_connections: [{ from: parent, to: id, via_choice_index: 0, connection_type: 'choice' }],
      } as never
    })
    const marks = vi.fn()
    const mark = useGraphStore.getState().markVersionOrigin
    useGraphStore.setState({
      markVersionOrigin: (origin) => {
        marks(origin, useGraphStore.getState().nodes.length)
        mark(origin)
      },
    })
    const { result: hook } = renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await act(async () => {
      await hook.current.startBatchGenerate(['P1', 'P2', 'P3'])
    })
    useGraphStore.setState({ markVersionOrigin: mark })
    expect(created).toBe(3)
    expect(useGraphStore.getState().nodes).toHaveLength(6)
    expect(marks.mock.calls).toEqual([['lot', 3]])
    await useGraphStore.getState().saveDialogue()
    const origins = vi.mocked(documentsAPI.putDocument).mock.calls.map((call) => call[1].versionOrigin)
    expect(origins.filter((origin) => origin === 'lot')).toHaveLength(1)
  })
})

describe('lot de sélection : la scène change pendant l’enregistrement ou se quitte', () => {
  const { saveDialogue } = useGraphStore.getState()
  const marked = () => useGraphStore.getState().pendingVersionOrigins.dette
  const nodeIds = () => useGraphStore.getState().nodes.map((node) => node.id)
  const lines = () => useReceivedTextsStore.getState().texts.map((text) => text.line)
  const leave = () => noteGraphEditorUnmounted(useGraphStore.getState())

  /** Une saisie attend ; `during` se joue pendant son enregistrement. */
  function pendingEdit(during: () => void): void {
    useGraphStore.setState({
      hasUnsavedChanges: true,
      saveDialogue: vi.fn(async () => {
        useGraphStore.setState({ hasUnsavedChanges: false })
        during()
        return {} as never
      }),
    })
  }

  function generateEach(during: () => void = () => {}): void {
    let created = 0
    vi.mocked(graphAPI.generateNode).mockImplementation(async (request) => {
      const parent = (request as { parent_node_id: string }).parent_node_id
      const id = `g${++created}`
      during()
      return {
        node: { id, speaker: 'Grish', line: `Texte ${id}`, choices: [] },
        nodes: null,
        suggested_connections: [{ from: parent, to: id, via_choice_index: 0, connection_type: 'choice' }],
      } as never
    })
  }

  const pendingReport = () =>
    useBatchNodeGenerationJobStore.setState({
      dialogue: { documentId: 'dette', label: 'La dette' },
      choiceKeys: { P1: ['P1-a'], P2: ['P2-a'] },
      pendingApplyReport: {
        items: ['P1', 'P2'].map((parent, rank) => ({
          parent_node_id: parent,
          status: 'ok',
          nodes: [{ id: `g${rank + 1}`, speaker: 'Grish', line: `Texte g${rank + 1}`, choices: [] }],
          suggested_connections: [{ from: parent, to: `g${rank + 1}`, via_choice_index: 0, connection_type: 'choice' }],
        })),
        cancelled: false,
        started_at: '',
        finished_at: '',
        ok_count: 2,
        error_count: 0,
        skipped_count: 0,
        total_nodes_generated: 2,
      },
    })

  const dropFirstChoice = () =>
    useGraphStore.setState((state) => ({
      nodes: state.nodes.map((node) => (node.id === 'P1' ? { ...node, data: { ...node.data, choices: [] } } : node)),
    }))

  beforeEach(() => {
    noteGraphEditorMounted()
    useGraphStore.getState().resetGraph()
    localStorage.clear()
    useReceivedTextsStore.setState({ texts: [] })
    vi.mocked(graphAPI.generateNode).mockReset()
    open([reply('P1', [choice('P1-a')]), reply('P2', [choice('P2-a'), choice('P2-b', 'DEJA')]), reply('DEJA', [])])
  })
  afterEach(() => {
    noteGraphEditorMounted()
    useGraphStore.setState({ saveDialogue })
    useBatchNodeGenerationJobStore.setState({ dialogue: null, choiceKeys: {}, pendingApplyReport: null, report: null })
  })

  it('petit lot, réponse partie : ni marque ni réplique comptée pour elle, la pose suivante marque', async () => {
    generateEach()
    const marksAtSecondCall: unknown[] = []
    pendingEdit(() => {
      dropFirstChoice()
      const generate = vi.mocked(graphAPI.generateNode).getMockImplementation()!
      vi.mocked(graphAPI.generateNode).mockImplementation((...args) => {
        marksAtSecondCall.push(marked())
        return generate(...args)
      })
    })
    const { result: hook } = renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await act(async () => {
      await hook.current.startBatchGenerate(['P1', 'P2'])
    })
    expect(marksAtSecondCall).toEqual([undefined])
    expect(marked()).toEqual({ origin: 'lot' })
    expect(lines()).toEqual(['Texte g1'])
    const report = hook.current.report!
    expect(report.items.map((item) => [item.status, item.nodes.map((node) => node.id)])).toEqual([
      ['skipped', []],
      ['ok', ['g2']],
    ])
    expect(report.items[0].warning).toContain('Aucune réplique posée')
    expect(report).toMatchObject({ ok_count: 1, total_nodes_generated: 1 })
  })

  it.each([
    ['pendant la génération', true],
    ['pendant l’enregistrement', false],
  ])('petit lot, graphe quitté %s : rien de posé, plus rien de lancé', async (_name, duringCall) => {
    generateEach(duringCall ? leave : undefined)
    if (!duringCall) pendingEdit(leave)
    const { result: hook } = renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await act(async () => {
      await hook.current.startBatchGenerate(['P1', 'P2'])
    })
    expect(graphAPI.generateNode).toHaveBeenCalledTimes(1)
    expect(nodeIds()).toEqual(['P1', 'P2', 'DEJA'])
    expect(lines()).toEqual(['Texte g1'])
    expect(marked()).toBeUndefined()
    expect(hook.current.report?.items.map((item) => item.status)).toEqual(['skipped', 'cancelled'])
    expect(useGraphStore.getState().isGenerating).toBe(false)
  })

  it('job serveur, réponse partie : la pose suivante marque', async () => {
    pendingEdit(dropFirstChoice)
    pendingReport()
    renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await vi.waitFor(() => expect(nodeIds()).toContain('g2'))
    expect(nodeIds()).not.toContain('g1')
    expect(lines()).toEqual(['Texte g1'])
    expect(marked()).toEqual({ origin: 'lot' })
  })

  it('job serveur, graphe quitté pendant l’enregistrement : tout reste lisible, rien de posé', async () => {
    pendingEdit(leave)
    pendingReport()
    renderHook(() => useBatchGenerateFromNodes(vi.fn()))
    await vi.waitFor(() => expect(lines()).toHaveLength(2))
    expect(nodeIds()).toEqual(['P1', 'P2', 'DEJA'])
    expect(marked()).toBeUndefined()
  })

  it('job serveur fini hors de la scène : posé au remontage de son éditeur', async () => {
    leave()
    pendingReport()
    const onDeleted = vi.fn()
    const toast = vi.fn()
    const { unmount } = renderHook(() => {
      useDialogueLoader(toast, null, onDeleted)
      return useBatchGenerateFromNodes(toast)
    })
    await vi.waitFor(() => expect(nodeIds()).toEqual(expect.arrayContaining(['g1', 'g2'])))
    expect(lines()).toEqual([])
    unmount()
  })
})

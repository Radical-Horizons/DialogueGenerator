/**
 * Lots FR88 : changer de dialogue pendant un lot n'écrit jamais dans l'autre.
 * Les stores sont les vrais ; seules les API sont simulées.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StrictMode } from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useBatchGenerateFromNodes } from './useBatchGenerateFromNodes'
import * as batchApi from '../api/batchNodeGeneration'
import * as graphAPI from '../api/graph'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'

vi.mock('../api/batchNodeGeneration', async () => {
  const actual = await vi.importActual<typeof import('../api/batchNodeGeneration')>(
    '../api/batchNodeGeneration'
  )
  return {
    ...actual,
    startBatchGenerateFromNodesJob: vi.fn(),
    getBatchGenerateFromNodesJob: vi.fn(),
    cancelBatchGenerateFromNodesJob: vi.fn(),
  }
})
vi.mock('../api/graph', () => ({ generateNode: vi.fn(), detectContextDropping: vi.fn() }))
vi.mock('../utils/graphJournal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/graphJournal')>()),
  writeJournalEntry: vi.fn().mockResolvedValue(undefined),
  acknowledgeJournal: vi.fn().mockResolvedValue(undefined),
  readJournalEntry: vi.fn().mockResolvedValue(null),
  discardJournal: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('../components/shared/Toast', () => ({ toastManager: { show: vi.fn() } }))

function openDialogue(documentId: string, ids: string[]): void {
  const loadSeq = useGraphStore.getState().incrementLoadSeq()
  const nodes: Node[] = ids.map((id) => ({
    id,
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { id, speaker: 'PNJ', line: `${documentId} ${id}`, choices: [{ text: 'Continuer' }] },
  }))
  useGraphStore.getState().applyLoadResult({
    nodes,
    edges: [],
    document: { schemaVersion: '1.1.0', nodes: [] },
    layout: { nodes: {} },
    metadata: { title: documentId, node_count: ids.length, edge_count: 0, filename: documentId },
    documentId,
    documentRevision: 1,
    layoutRevision: 1,
    loadSeq,
  })
}

const IDS = Array.from({ length: 10 }, (_, i) => `n${i}`)

const REPORT: batchApi.BatchGenerateReport = {
  items: [
    {
      parent_node_id: 'n0',
      status: 'ok',
      nodes: [{ id: 'enfant-de-a', speaker: 'PNJ', line: 'Écrit pour A' }],
      suggested_connections: [
        { from: 'n0', to: 'enfant-de-a', via_choice_index: 0, connection_type: 'choice' },
      ],
    },
    { parent_node_id: 'n1', status: 'error', nodes: [], suggested_connections: [] },
    { parent_node_id: 'n2', status: 'error', nodes: [], suggested_connections: [] },
  ],
  cancelled: false,
  started_at: 't0',
  finished_at: 't1',
  ok_count: 1,
  error_count: 2,
  skipped_count: 0,
  total_nodes_generated: 1,
}

function completedStatus(): batchApi.BatchGenerateJobStatus {
  return {
    job_id: 'job-1',
    status: 'completed',
    current: 10,
    total: 10,
    detail: '',
    cancelled: false,
    report: REPORT,
  }
}

const nodeIds = () => useGraphStore.getState().nodes.map((n) => n.id)

describe('useBatchGenerateFromNodes, dialogue changé pendant le lot', () => {
  const toast = vi.fn()
  const messages = () => toast.mock.calls.map((call) => call[0]).join('\n')

  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.getState().resetGraph()
    useBatchNodeGenerationJobStore.setState({
      jobId: null,
      status: null,
      isPolling: false,
      report: null,
      pendingApplyReport: null,
    })
    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({
      job_id: 'job-1',
      status: 'queued',
      total: 10,
    })
    openDialogue('dialogue-a', IDS)
  })

  it('petit lot : le parent suivant n’est pas généré dans l’autre dialogue', async () => {
    let release!: (value: Awaited<ReturnType<typeof graphAPI.generateNode>>) => void
    vi.mocked(graphAPI.generateNode).mockReturnValue(
      new Promise<Awaited<ReturnType<typeof graphAPI.generateNode>>>((resolve) => {
        release = resolve
      })
    )
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    let run!: Promise<void>
    act(() => {
      run = result.current.startBatchGenerate(['n0', 'n1'])
    })
    await waitFor(() => expect(graphAPI.generateNode).toHaveBeenCalledTimes(1))

    await act(async () => {
      openDialogue('dialogue-b', IDS)
      release({ node: { id: 'enfant-de-a' }, suggested_connections: [], parent_node_id: 'n0' })
      await run
    })

    expect(graphAPI.generateNode).toHaveBeenCalledTimes(1)
    expect(nodeIds()).toEqual(IDS)
    expect(result.current.report?.ok_count).toBe(0)
    expect(result.current.report?.items.map((i) => i.status)).toEqual(['error', 'cancelled'])
    expect(messages()).toContain('dialogue-a')
  })

  it('job serveur : le rapport attend le retour sur son dialogue', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(IDS)
      openDialogue('dialogue-b', IDS)
    })
    await waitFor(() => expect(messages()).toContain('dialogue-a'))

    expect(nodeIds()).toEqual(IDS)
    expect(useGraphStore.getState().hasUnsavedChanges).toBe(false)
    expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).not.toBeNull()

    await act(async () => {
      openDialogue('dialogue-a', IDS)
    })
    await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
    expect(nodeIds().filter((id) => id === 'enfant-de-a')).toHaveLength(1)
    expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).toBeNull()
  })

  it('« Annuler » : les nœuds déjà générés arrivent quand même dans leur dialogue', async () => {
    // Le serveur se dit « cancelled » dès la demande, mais ne joint le rapport qu'une
    // fois terminé le nœud de départ en cours.
    let cancelAsked = false
    let runnerDone = false
    const running = { ...completedStatus(), status: 'running' as const, report: null }
    vi.mocked(batchApi.cancelBatchGenerateFromNodesJob).mockImplementation(async () => {
      cancelAsked = true
      return { ...running, status: 'cancelled', cancelled: true }
    })
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockImplementation(async () => {
      if (!cancelAsked) return running
      if (!runnerDone) return { ...running, status: 'cancelled', cancelled: true }
      return {
        ...completedStatus(),
        status: 'cancelled',
        cancelled: true,
        report: { ...REPORT, cancelled: true },
      }
    })
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(IDS)
    })

    await act(async () => {
      result.current.cancelBatchGenerate()
    })
    const polls = () => vi.mocked(batchApi.getBatchGenerateFromNodesJob).mock.calls.length
    const before = polls()
    await waitFor(() => expect(polls()).toBeGreaterThan(before), { timeout: 3000 })
    expect(result.current.isGenerating).toBe(true)
    expect(result.current.progress?.detail).toMatch(/Annulation/)

    runnerDone = true
    await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'), { timeout: 3000 })
    expect(result.current.isGenerating).toBe(false)
    expect(result.current.report?.cancelled).toBe(true)
  })

  it('au remontage de l’éditeur, le rapport en attente n’est appliqué qu’une fois', async () => {
    useBatchNodeGenerationJobStore.setState({
      dialogue: { documentId: 'dialogue-a', label: 'dialogue-a' },
      pendingApplyReport: REPORT,
    })

    renderHook(() => useBatchGenerateFromNodes(toast), { wrapper: StrictMode })

    await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
    expect(nodeIds().filter((id) => id === 'enfant-de-a')).toHaveLength(1)
  })

  it('un lot en attente n’est pas effacé par le lancement d’un autre', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(IDS)
      openDialogue('dialogue-b', IDS)
    })
    await waitFor(() =>
      expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).not.toBeNull()
    )

    await act(async () => {
      await result.current.startBatchGenerate(IDS)
    })

    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
    expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).not.toBeNull()
  })

  it('« Réessayer les échecs » ne relance rien depuis un autre dialogue', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(IDS)
    })
    await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))

    await act(async () => {
      openDialogue('dialogue-b', IDS)
      await result.current.retryFailedParents()
    })

    expect(graphAPI.generateNode).not.toHaveBeenCalled()
    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
    expect(messages()).toContain('dialogue-a')
  })

  it('« Reprendre » un lot interrompu exige son dialogue', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue({
      ...completedStatus(),
      status: 'interrupted',
    })
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(IDS)
    })
    await waitFor(() =>
      expect(useBatchNodeGenerationJobStore.getState().status).toBe('interrupted')
    )

    await act(async () => {
      openDialogue('dialogue-b', IDS)
      await result.current.retryFailedParents()
    })

    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
    expect(messages()).toContain('dialogue-a')
  })
})

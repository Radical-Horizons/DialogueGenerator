/**
 * Tests hook génération batch multi-parents FR88.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useBatchGenerateFromNodes } from './useBatchGenerateFromNodes'
import * as batchApi from '../api/batchNodeGeneration'
import { SCENE_DEFAULT_INSTRUCTION } from '../utils/sceneSheet'
import { useLLMStore } from '../store/llmStore'
import { apiRefusal } from '../testFixtures/apiErrors'
import { NOTHING_TO_GENERATE } from '../utils/errorCodes'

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

vi.mock('../api/authorProfiles', () => ({
  listAuthorProfilesApi: vi.fn().mockResolvedValue([]),
  listPrebuiltAuthorProfilesApi: vi.fn().mockResolvedValue([
    { id: 'sobre', name: 'Sobre', description: '', content: 'Sois sobre.' },
  ]),
}))

// Pose et version « Avant un lot » : jouées sur le vrai store dans `sceneVersionOrigins.test.ts`.
vi.mock('../store/utils/versionOrigin', () => ({ savePendingEdits: vi.fn().mockResolvedValue(undefined) }))
vi.mock('../store/utils/batchPlacement', () => ({
  choiceKeysOfNode: () => [],
  placeBatchResult: (_parentId: string, _keys: string[], result: object) => ({
    placed: result,
    unplaced: [],
    reason: 'gone',
  }),
  keepUnplacedNodes: vi.fn(),
}))

const generateFromNode = vi.fn()
const applyGenerateNodeResponse = vi.fn()
const startPolling = vi.fn()

const defaultNodes = [
  {
    id: 'a',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { choices: [{ text: '1' }, { text: '2' }] },
  },
  {
    id: 'b',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { choices: [{ text: '1', targetNode: 'a' }] },
  },
  {
    id: 'c',
    type: 'dialogueNode',
    position: { x: 0, y: 0 },
    data: { choices: [{ text: '1' }] },
  },
]

const graphState = {
  selectedNodeIds: ['a', 'b', 'c'] as string[],
  nodes: defaultNodes as typeof defaultNodes,
  dialogueMetadata: { filename: 'demo.json', node_count: 3, edge_count: 0 },
  generateFromNode,
  applyGenerateNodeResponse,
  scene: null as Record<string, unknown> | null,
  ensureSceneStored: vi.fn(),
  markVersionOrigin: vi.fn(),
  layout: null as Record<string, unknown> | null,
}

vi.mock('../store/graphStore', () => ({
  useGraphStore: Object.assign(
    (selector?: (s: typeof graphState) => unknown) =>
      selector ? selector(graphState) : graphState,
    {
      getState: () => graphState,
    }
  ),
}))

const jobStoreOverrides: Record<string, unknown> = {}

function jobStoreState(): Record<string, unknown> {
  return {
    jobId: null,
    status: null,
    isPolling: false,
    current: 0,
    total: 0,
    detail: '',
    report: null,
    pendingApplyReport: null,
    choiceKeys: {},
    contexts: {},
    startPolling,
    resumeKeptLot: vi.fn(),
    cancelActiveJob: vi.fn(),
    startApply: vi.fn(),
    finishApply: vi.fn(),
    dismissReport: vi.fn(),
    ...jobStoreOverrides,
  }
}

vi.mock('../store/batchNodeGenerationJobStore', () => ({
  useBatchNodeGenerationJobStore: Object.assign(
    (selector?: (s: Record<string, unknown>) => unknown) => {
      const state = jobStoreState()
      return selector ? selector(state) : state
    },
    { getState: () => jobStoreState() }
  ),
}))

describe('useBatchGenerateFromNodes', () => {
  const toast = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    for (const key of Object.keys(jobStoreOverrides)) delete jobStoreOverrides[key]
    graphState.selectedNodeIds = ['a', 'b', 'c']
    graphState.nodes = defaultNodes
    graphState.dialogueMetadata = { filename: 'demo.json', node_count: 3, edge_count: 0 }
    graphState.scene = null
    graphState.layout = null
    useLLMStore.setState({ model: 'gpt-6-luna', reasoningEffort: 'default' })
    generateFromNode.mockResolvedValue({
      nodeId: 'new-1',
      batchInfo: {
        generatedChoices: 1,
        connectedChoices: 0,
        failedChoices: 0,
        totalChoices: 2,
      },
    })
  })

  it('réplique sans suite à écrire : passée sur son code, le lot continue ; son texte seul ne suffit pas', async () => {
    generateFromNode
      .mockRejectedValueOnce(apiRefusal('Plus rien ici.', { code: NOTHING_TO_GENERATE }))
      .mockRejectedValueOnce(apiRefusal('Tous les choix sont déjà connectés.'))

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(['a', 'c'])
    })
    expect(result.current.report?.items.map(({ parent_node_id, status }) => [parent_node_id, status])).toEqual([
      ['a', 'skipped'],
      ['c', 'error'],
    ])
  })

  it('no-op when fewer than 2 parents', async () => {
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(['only-one'])
    })
    expect(toast).toHaveBeenCalledWith('Sélectionner au moins 2 répliques.', 'warning')
    expect(generateFromNode).not.toHaveBeenCalled()
  })

  it('runs sequential generateFromNode for small selection', async () => {
    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(['a', 'b', 'c'])
    })
    await waitFor(() => {
      expect(generateFromNode).toHaveBeenCalled()
    })
    expect(generateFromNode).toHaveBeenCalledTimes(2)
    expect(result.current.report?.ok_count).toBe(2)
    expect(result.current.report?.skipped_count).toBe(1)
    const firstCallOpts = generateFromNode.mock.calls[0][2]
    expect(typeof firstCallOpts.onBatchProgress).toBe('function')
    // Modèle de session (barre d'état de la scène, story 20.5).
    expect(firstCallOpts.llm_model_identifier).toBe('gpt-6-luna')
  })

  it('petit lot : un emplacement ouvert est celui du serveur (END libre, test écrit en entier complet)', async () => {
    graphState.nodes = [
      { id: 'fin', choices: [{ text: '1', targetNode: 'END' }] },
      { id: 'test-ecrit', choices: [{
        text: '1',
        test: 'Raison+Logique:8',
        testCriticalFailureNode: 'fin',
        testFailureNode: 'fin',
        testSuccessNode: 'fin',
        testCriticalSuccessNode: 'fin',
      }] },
      { id: 'test-a-moitie', choices: [{
        text: '1',
        test: 'Raison+Logique:8',
        testSuccessNode: 'fin',
        testFailureNode: 'END',
      }] },
    ].map(({ id, choices }) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { choices },
    })) as typeof defaultNodes

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(['fin', 'test-ecrit', 'test-a-moitie'])
    })

    expect(generateFromNode.mock.calls.map((call) => call[0])).toEqual(['fin', 'test-a-moitie'])
    expect(result.current.report?.skipped_count).toBe(1)
  })

  describe('suites vers une carte disparue', () => {
    const parents = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        id: `p${index}`,
        type: 'dialogueNode',
        position: { x: 0, y: 0 },
        data: {
          choices: [
            {
              text: '1',
              test: 'Raison+Logique:8',
              testCriticalFailureNode: 'p0',
              testFailureNode: 'p0',
              testSuccessNode: index === 0 ? 'p1' : 'disparue',
              testCriticalSuccessNode: 'p0',
            },
          ],
        },
      })) as unknown as typeof defaultNodes

    it('petit lot : la cible disparue laisse la réponse à écrire', async () => {
      graphState.nodes = parents(3)
      const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await result.current.startBatchGenerate(['p0', 'p1', 'p2'])
      })
      expect(generateFromNode.mock.calls.map((call) => call[0])).toEqual(['p1', 'p2'])
    })

    it('job serveur : la cible disparue n’est pas envoyée', async () => {
      graphState.nodes = parents(batchApi.BATCH_GENERATE_JOB_MIN)
      vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({ job_id: 'j', total: 1 } as never)
      const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await result.current.startBatchGenerate(graphState.nodes.map((n) => n.id))
      })
      const [request] = vi.mocked(batchApi.startBatchGenerateFromNodesJob).mock.calls[0]
      expect(request.parents).toHaveLength(batchApi.BATCH_GENERATE_JOB_MIN)
      expect(JSON.stringify(request.parents.map((p) => p.parent_node_content))).not.toContain('disparue')
    })
  })

  it('met à jour le detail Réplique i/N — j/k via onBatchProgress', async () => {
    let releaseFirst!: (value: {
      nodeId: string
      batchInfo: Record<string, number>
    }) => void
    const firstDone = new Promise<{
      nodeId: string
      batchInfo: Record<string, number>
    }>((resolve) => {
      releaseFirst = resolve
    })

    generateFromNode.mockImplementationOnce(
      async (
        _id: string,
        _instr: string,
        options: { onBatchProgress?: (j: number, k: number) => void }
      ) => {
        options.onBatchProgress?.(1, 2)
        return firstDone
      }
    )

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))

    let runPromise: Promise<void>
    act(() => {
      runPromise = result.current.startBatchGenerate(['a', 'c'])
    })

    await waitFor(() => {
      expect(result.current.progress?.detail).toMatch(/Réplique 1\/2 — 1\/2/)
    })

    await act(async () => {
      releaseFirst({
        nodeId: 'new-1',
        batchInfo: {
          generatedChoices: 1,
          connectedChoices: 0,
          failedChoices: 0,
          totalChoices: 2,
        },
      })
      await runPromise!
    })
  })

  it('starts server job when N >= 10', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    graphState.selectedNodeIds = ids
    graphState.nodes = ids.map((id) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { choices: [{ text: '1' }] },
    }))
    graphState.dialogueMetadata = { filename: 'big.json', node_count: 10, edge_count: 0 }

    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({
      job_id: 'job-1',
      status: 'queued',
      total: 10,
    })

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(ids)
    })
    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalled()
    expect(startPolling).toHaveBeenCalledWith('job-1', { documentId: 'big.json', label: 'big' }, expect.anything(), expect.anything())
    expect(generateFromNode).not.toHaveBeenCalled()
    expect(vi.mocked(batchApi.startBatchGenerateFromNodesJob).mock.calls[0][0].llm_model_identifier).toBe(
      'gpt-6-luna',
    )
  })

  it('job serveur : chaque parent porte la fiche de scène et le brief, pas l’instantané du nœud', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    graphState.nodes = ids.map((id) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: {
        choices: [{ text: '1' }],
        gddContextSelectionsSnapshot: { characters_full: ['Ancien PNJ'] },
      },
    })) as typeof defaultNodes
    graphState.scene = {
      npcs: [{ name: 'PNJ de la fiche', entryId: null }],
      pc: { name: 'Uresaïr', entryId: null },
      place: { name: 'Lieu de la fiche', entryId: null },
      brief: 'Il demande une réparation.',
      linkedEntries: [],
      tones: ['tension'],
      authorProfileId: 'sobre',
    }
    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({
      job_id: 'job-1',
      status: 'queued',
      total: 10,
    })

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(ids)
    })

    expect(graphState.ensureSceneStored).toHaveBeenCalled()
    const body = vi.mocked(batchApi.startBatchGenerateFromNodesJob).mock.calls[0][0]
    expect(body.narrative_tags).toEqual(['tension'])
    expect(body.author_profile).toBe('Sois sobre.')
    const [first] = body.parents
    expect(first.npc_speaker_id).toBe('PNJ de la fiche')
    expect(first.player_character_id).toBe('Uresaïr')
    expect(first.context_selections.scene_location).toEqual({ lieu: 'Lieu de la fiche' })
    expect(first.context_selections.characters_full).toEqual(['PNJ de la fiche'])
    expect(first.user_instructions).toBe(
      `Brief de la scène : Il demande une réparation.\n\n${SCENE_DEFAULT_INSTRUCTION}`,
    )
  })

  it('job serveur : budget de la fiche et raisonnement de session (20.25)', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    graphState.nodes = ids.map((id) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { choices: [{ text: '1' }] },
    })) as typeof defaultNodes
    graphState.scene = {
      npcs: [{ name: 'PNJ de la fiche', entryId: null }],
      pc: { name: 'Uresaïr', entryId: null },
      place: null,
      brief: '',
      linkedEntries: [],
      contextBudget: 20000,
    }
    useLLMStore.setState({ model: 'gpt-6.2-sol', reasoningEffort: 'high' })
    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({
      job_id: 'job-1',
      status: 'queued',
      total: 10,
    })

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.startBatchGenerate(ids)
    })

    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledWith(
      expect.objectContaining({ max_context_tokens: 20000, reasoning_effort: 'high' }),
    )
  })

  it('ignores a second startBatchGenerate call fired while the first job creation is in flight (anti double-clic)', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    graphState.selectedNodeIds = ids
    graphState.nodes = ids.map((id) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { choices: [{ text: '1' }] },
    }))
    graphState.dialogueMetadata = { filename: 'big.json', node_count: 10, edge_count: 0 }

    let resolveCreate!: (value: { job_id: string; status: string; total: number }) => void
    const createPromise = new Promise<{ job_id: string; status: string; total: number }>(
      (resolve) => {
        resolveCreate = resolve
      }
    )
    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockReturnValue(createPromise)

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))

    let firstCall!: Promise<void>
    let secondCall!: Promise<void>
    act(() => {
      firstCall = result.current.startBatchGenerate(ids)
      // Simule un second clic avant que la création de job (réseau) ne résolve.
      secondCall = result.current.startBatchGenerate(ids)
    })

    await act(async () => {
      resolveCreate({ job_id: 'job-1', status: 'queued', total: 10 })
      await firstCall
      await secondCall
    })

    expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
  })

  it('« Reprendre » un lot interrompu reposte le même lot avec resume_job_id, sans boucle locale', async () => {
    const ids = Array.from({ length: 10 }, (_, i) => `n${i}`)
    graphState.nodes = ids.map((id) => ({
      id,
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { choices: [{ text: '1' }] },
    }))
    Object.assign(jobStoreOverrides, {
      jobId: 'job-interrupted',
      status: 'interrupted',
      report: {
        items: ids.map((id, i) => ({
          parent_node_id: id,
          status: i < 4 ? 'ok' : 'cancelled',
          nodes: i < 4 ? [{ id: `child-${id}` }] : [],
          suggested_connections: [],
        })),
        cancelled: false,
        started_at: 't0',
        finished_at: '',
        ok_count: 4,
        error_count: 0,
        skipped_count: 6,
        total_nodes_generated: 4,
      },
    })
    vi.mocked(batchApi.startBatchGenerateFromNodesJob).mockResolvedValue({
      job_id: 'job-interrupted',
      status: 'queued',
      total: 10,
    })

    const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
    await act(async () => {
      await result.current.retryFailedParents()
    })

    const body = vi.mocked(batchApi.startBatchGenerateFromNodesJob).mock.calls[0][0]
    expect(body.resume_job_id).toBe('job-interrupted')
    expect(body.parents.map((p) => p.parent_node_id)).toEqual(ids)
    expect(startPolling).toHaveBeenCalledWith(
      'job-interrupted',
      { documentId: 'demo.json', label: 'demo' },
      expect.anything(),
      expect.anything(),
    )
    expect(generateFromNode).not.toHaveBeenCalled()
    expect(applyGenerateNodeResponse).not.toHaveBeenCalled()
  })
})

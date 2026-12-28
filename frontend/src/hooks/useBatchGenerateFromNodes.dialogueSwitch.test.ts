/**
 * Lots FR88 : changer de dialogue pendant un lot n'écrit jamais dans l'autre.
 * Les stores sont les vrais ; seules les API sont simulées.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { StrictMode } from 'react'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useBatchGenerateFromNodes } from './useBatchGenerateFromNodes'
import * as batchApi from '../api/batchNodeGeneration'
import * as graphAPI from '../api/graph'
import { useAuthStore } from '../store/authStore'
import { useBatchNodeGenerationJobStore } from '../store/batchNodeGenerationJobStore'
import { useGraphStore } from '../store/graphStore'
import { readKeptLot } from '../store/keptSelectionLot'
import { useReceivedTextsStore } from '../store/receivedTexts'
import { useTemplateSessionStore } from '../store/templateSessionStore'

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
vi.mock('../store/toastStore', () => ({ toastManager: { show: vi.fn() } }))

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
    acknowledgedLayout: null,
    acknowledgedScene: null,
    scene: null,
    canEditDocument: true,
    canDeleteDocument: false,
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
    sessionStorage.clear()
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

  it('session passée en invité pendant l’appel : le texte payé est gardé sans place, pas compté', async () => {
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
    const before = useAuthStore.getState()
    try {
      await act(async () => {
        useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true } })
        release({
          node: { id: 'enfant-de-a', speaker: 'PNJ', line: 'Écrit pour A' },
          suggested_connections: [
            { from: 'n0', to: 'enfant-de-a', via_choice_index: 0, connection_type: 'choice' },
          ],
          parent_node_id: 'n0',
        })
        await run
      })
      expect(graphAPI.generateNode).toHaveBeenCalledTimes(1)
      expect(nodeIds()).toEqual(IDS)
      expect(result.current.report?.items.map((i) => i.status)).toEqual(['error', 'cancelled'])
      expect(useReceivedTextsStore.getState().texts.map((text) => [text.dialogueId, text.line])).toEqual([
        ['dialogue-a', 'Écrit pour A'],
      ])
    } finally {
      useAuthStore.setState(before)
      useReceivedTextsStore.setState({ texts: [] })
      localStorage.clear()
    }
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

  describe('page rechargée', () => {
    /** La page neuve : même onglet (`sessionStorage`), stores vides, aucune scène ouverte. */
    const reloadPage = () => {
      useBatchNodeGenerationJobStore.setState({
        jobId: null,
        dialogue: null,
        status: null,
        isPolling: false,
        report: null,
        pendingApplyReport: null,
        choiceKeys: {},
        contexts: {},
      })
      useGraphStore.getState().resetGraph()
    }

    it('lot en cours : son suivi reprend, ses répliques se posent une fois la scène rouverte', async () => {
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockReturnValueOnce(new Promise(() => {}))
      const before = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await before.result.current.startBatchGenerate(IDS)
      })
      before.unmount()
      act(reloadPage)

      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
      renderHook(() => useBatchGenerateFromNodes(toast))
      await waitFor(() => expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).not.toBeNull())
      expect(messages()).not.toContain('rouvrez')

      await act(async () => openDialogue('dialogue-a', IDS))
      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
      expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)

      act(reloadPage)
      await act(async () => openDialogue('dialogue-a', IDS))
      renderHook(() => useBatchGenerateFromNodes(toast))
      expect(useBatchNodeGenerationJobStore.getState().jobId).toBeNull()
    })

    it('rapport arrivé hors de sa scène : gardé, sans redemander un lot que le serveur a pu oublier', async () => {
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
      const before = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await before.result.current.startBatchGenerate(IDS)
        openDialogue('dialogue-b', IDS)
      })
      await waitFor(() => expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).not.toBeNull())
      before.unmount()
      act(reloadPage)
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockRejectedValue({ response: { status: 404 } })

      renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => openDialogue('dialogue-a', IDS))
      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
    })

    it('lot interrompu par le serveur : « Reprendre » revient à l’écran, « Fermer » l’abandonne', async () => {
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue({ ...completedStatus(), status: 'interrupted' })
      const before = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await before.result.current.startBatchGenerate(IDS)
      })
      before.unmount()
      act(reloadPage)

      const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
      await waitFor(() => expect(useBatchNodeGenerationJobStore.getState().status).toBe('interrupted'))
      expect(result.current.showModal).toBe(false)
      await act(async () => openDialogue('dialogue-a', IDS))
      expect(result.current.showModal).toBe(true)
      expect(result.current.report?.ok_count).toBe(1)

      act(() => result.current.dismissReport())
      act(reloadPage)
      renderHook(() => useBatchGenerateFromNodes(toast))
      expect(useBatchNodeGenerationJobStore.getState().jobId).toBeNull()
    })
  })

  describe('rapport en cours de pose', () => {
    const { saveDialogue } = useGraphStore.getState()
    let finishSave: () => void
    /** Une saisie attend, et son enregistrement reste en vol : la pose l'attend. */
    beforeEach(() => {
      const saving = new Promise<void>((resolve) => {
        finishSave = resolve
      })
      useGraphStore.setState({
        hasUnsavedChanges: true,
        saveDialogue: vi.fn(async () => {
          await saving
          useGraphStore.setState({ hasUnsavedChanges: false })
          return {} as never
        }),
      })
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
    })
    afterEach(() => useGraphStore.setState({ saveDialogue }))

    const startPlacing = async () => {
      const hook = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await hook.result.current.startBatchGenerate(IDS)
      })
      await waitFor(() => expect(useGraphStore.getState().saveDialogue).toHaveBeenCalled())
      expect(nodeIds()).toEqual(IDS)
      return hook
    }

    it('gardé tant que l’enregistrement d’avant la pose n’est pas fini, puis oublié', async () => {
      await startPlacing()
      expect(readKeptLot()?.report).toEqual(REPORT)

      await act(async () => finishSave())
      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
      expect(readKeptLot()).toBeNull()
    })

    it('éditeur remonté pendant l’attente : posé une seule fois, sans texte en double', async () => {
      const { unmount } = await startPlacing()
      unmount()
      renderHook(() => useBatchGenerateFromNodes(toast))

      await act(async () => finishSave())
      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
      expect(nodeIds().filter((id) => id === 'enfant-de-a')).toHaveLength(1)
      expect(useReceivedTextsStore.getState().texts).toEqual([])
    })
  })

  describe('suivi coupé, lot encore au serveur', () => {
    const loseTrack = async () => {
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockRejectedValue({ response: { status: 401 } })
      const hook = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await hook.result.current.startBatchGenerate(IDS)
      })
      await waitFor(() => expect(useBatchNodeGenerationJobStore.getState().status).toBe('error'))
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(completedStatus())
      return hook
    }

    it('lancer un autre lot reprend d’abord le premier, au lieu de prendre sa place', async () => {
      const { result } = await loseTrack()
      await act(async () => {
        await result.current.startBatchGenerate(IDS)
      })

      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
      expect(batchApi.startBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
      expect(result.current.isGenerating).toBe(false)
    })

    it('page rechargée en invité après une session expirée : gardé, repris une fois reconnecté', async () => {
      const { unmount } = await loseTrack()
      unmount()
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockClear()
      act(() => useAuthStore.setState({ user: { role: 'guest' } as never }))

      renderHook(() => useBatchGenerateFromNodes(toast))
      expect(batchApi.getBatchGenerateFromNodesJob).not.toHaveBeenCalled()
      expect(readKeptLot()?.jobId).toBe('job-1')

      act(() => useAuthStore.setState({ user: { role: 'writer' } as never }))
      await waitFor(() => expect(nodeIds()).toContain('enfant-de-a'))
    })
    afterEach(() => useAuthStore.setState({ user: null }))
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

  describe('fiche de scène changée entre le lancement et la pose', () => {
    const item = (parent: string, child: string): batchApi.BatchGenerateParentItem => ({
      parent_node_id: parent,
      status: 'ok',
      nodes: [{ id: child, speaker: 'PNJ', line: child }],
      suggested_connections: [{ from: parent, to: child, via_choice_index: 0, connection_type: 'choice' }],
      context_gdd_content_fingerprint: `v2:${child}`,
      context_gdd_selections: { locations_full: [`noté-${child}`] },
    })
    const moveTo = (name: string) =>
      useGraphStore.getState().updateScene((sheet) => ({ ...sheet, place: { name, entryId: null } }))
    /** Lieu du contexte comparé aux répliques posées, dans l'ordre des poses. */
    const comparedPlaces = () =>
      vi.mocked(graphAPI.detectContextDropping).mock.calls.map(
        ([request]) => request.context_selections?.scene_location?.lieu
      )

    beforeEach(() => {
      vi.mocked(graphAPI.detectContextDropping).mockResolvedValue({ case_count: 0 } as never)
      useTemplateSessionStore.setState({ contextDroppingRulesOverlay: {} as never })
      moveTo('Forge')
    })
    afterEach(() => useTemplateSessionStore.setState({ contextDroppingRulesOverlay: null }))

    it('chaque réplique garde les fiches notées au serveur et se compare au contexte envoyé', async () => {
      let finish!: (status: batchApi.BatchGenerateJobStatus) => void
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockReturnValue(
        new Promise((resolve) => {
          finish = resolve
        })
      )
      const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await result.current.startBatchGenerate(IDS)
      })
      await act(async () => {
        moveTo('Port')
        finish({ ...completedStatus(), report: { ...REPORT, items: [item('n0', 'g0')] } })
      })
      await waitFor(() => expect(nodeIds()).toContain('g0'))

      expect(comparedPlaces()).toEqual(['Forge'])
      expect(useGraphStore.getState().nodes.find((n) => n.id === 'g0')?.data).toMatchObject({
        contextGddContentFingerprint: 'v2:g0',
        gddContextSelectionsSnapshot: { locations_full: ['noté-g0'] },
      })
    })

    it('« Reprendre » : le premier contexte pour les répliques déjà écrites, le nouveau pour les autres', async () => {
      const cut: batchApi.BatchGenerateParentItem = {
        parent_node_id: 'n1',
        status: 'cancelled',
        nodes: [],
        suggested_connections: [],
      }
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValueOnce({
        ...completedStatus(),
        status: 'interrupted',
        report: { ...REPORT, items: [item('n0', 'g0'), cut] },
      })
      const { result } = renderHook(() => useBatchGenerateFromNodes(toast))
      await act(async () => {
        await result.current.startBatchGenerate(IDS)
      })
      await waitFor(() => expect(useBatchNodeGenerationJobStore.getState().status).toBe('interrupted'))

      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue({
        ...completedStatus(),
        report: { ...REPORT, items: [item('n0', 'g0'), item('n1', 'g1')] },
      })
      await act(async () => {
        moveTo('Port')
        await result.current.retryFailedParents()
      })
      await waitFor(() => expect(nodeIds()).toContain('g1'))

      expect(comparedPlaces()).toEqual(['Forge', 'Port'])
    })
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

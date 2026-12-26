/**
 * Polling app-level génération batch FR88 face à un redémarrage serveur.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useBatchNodeGenerationJobStore } from './batchNodeGenerationJobStore'
import * as batchApi from '../api/batchNodeGeneration'
import type { BatchGenerateJobStatus } from '../api/batchNodeGeneration'
import { keepLot, readKeptLot } from './keptSelectionLot'
import { useAuthStore } from './authStore'
import { toastManager } from './toastStore'

vi.mock('../api/batchNodeGeneration', () => ({
  getBatchGenerateFromNodesJob: vi.fn(),
  cancelBatchGenerateFromNodesJob: vi.fn(),
}))

vi.mock('./toastStore', () => ({
  toastManager: { show: vi.fn() },
}))

const partialReport = {
  items: [
    { parent_node_id: 'n0', status: 'ok' as const, nodes: [{ id: 'c0' }], suggested_connections: [] },
    { parent_node_id: 'n1', status: 'cancelled' as const, nodes: [], suggested_connections: [] },
  ],
  cancelled: false,
  started_at: 't0',
  finished_at: '',
  ok_count: 1,
  error_count: 0,
  skipped_count: 1,
  total_nodes_generated: 1,
}

function jobStatus(partial: Partial<BatchGenerateJobStatus>): BatchGenerateJobStatus {
  return {
    job_id: 'job-1',
    status: 'running',
    current: 0,
    total: 2,
    detail: '',
    cancelled: false,
    ...partial,
  }
}

describe('batchNodeGenerationJobStore — redémarrage serveur', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    sessionStorage.clear()
    vi.mocked(batchApi.cancelBatchGenerateFromNodesJob).mockResolvedValue(jobStatus({}))
    useBatchNodeGenerationJobStore.setState({
      jobId: null,
      status: null,
      current: 0,
      total: 0,
      detail: '',
      report: null,
      error: null,
      isPolling: false,
      pendingApplyReport: null,
    })
  })

  afterEach(() => {
    useBatchNodeGenerationJobStore.getState().cancelActiveJob()
    vi.useRealTimers()
  })

  it('un job interrupted arrête le polling, garde le rapport partiel et n’applique rien', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(
      jobStatus({ status: 'interrupted', report: partialReport })
    )

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)

    const state = useBatchNodeGenerationJobStore.getState()
    expect(state.status).toBe('interrupted')
    expect(state.isPolling).toBe(false)
    expect(state.report).toEqual(partialReport)
    expect(state.pendingApplyReport).toBeNull()
    expect(toastManager.show).toHaveBeenCalledWith(
      expect.stringContaining('Reprendre'),
      'warning',
      8000
    )
  })

  it('une panne réseau passagère (redéploiement) ne coupe pas le polling', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockRejectedValueOnce({ response: { status: 502 } })
      .mockResolvedValueOnce(jobStatus({ status: 'interrupted', report: partialReport }))

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)
    expect(useBatchNodeGenerationJobStore.getState().isPolling).toBe(true)

    await vi.advanceTimersByTimeAsync(3000)

    expect(batchApi.getBatchGenerateFromNodesJob).toHaveBeenCalledTimes(3)
    expect(useBatchNodeGenerationJobStore.getState().status).toBe('interrupted')
    expect(toastManager.show).not.toHaveBeenCalledWith(expect.anything(), 'error', 8000)
  })

  it('annulé puis coupé par un redémarrage : les acquis sont à appliquer, sans « Reprendre »', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob)
      .mockResolvedValueOnce(jobStatus({}))
      .mockResolvedValue(jobStatus({ status: 'interrupted', report: partialReport }))

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)
    useBatchNodeGenerationJobStore.getState().cancelActiveJob()
    await vi.advanceTimersByTimeAsync(800)

    const state = useBatchNodeGenerationJobStore.getState()
    expect(state.status).toBe('cancelled')
    expect(state.isPolling).toBe(false)
    expect(state.pendingApplyReport).toEqual({ ...partialReport, cancelled: true })
  })

  it('un lot en erreur garde les nœuds déjà générés, à appliquer', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(
      jobStatus({ status: 'error', error: 'disque plein', report: partialReport })
    )

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)

    const state = useBatchNodeGenerationJobStore.getState()
    expect(state.status).toBe('error')
    expect(state.isPolling).toBe(false)
    expect(state.pendingApplyReport).toEqual(partialReport)
    expect(toastManager.show).toHaveBeenCalledWith(
      'disque plein — 1 nœud(s) déjà générés sont conservés',
      'error',
      8000
    )
  })

  it('un lot en erreur sans aucun nœud généré n’a rien à appliquer', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(
      jobStatus({
        status: 'error',
        error: 'modèle inconnu',
        report: { ...partialReport, items: [], ok_count: 0, total_nodes_generated: 0 },
      })
    )

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)

    expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).toBeNull()
    expect(toastManager.show).toHaveBeenCalledWith('modèle inconnu', 'error', 8000)
  })

  it('une annulation qui n’atteint pas le serveur est dite, et reste possible', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(jobStatus({}))
    vi.mocked(batchApi.cancelBatchGenerateFromNodesJob).mockRejectedValueOnce(new Error('Network Error'))

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)
    useBatchNodeGenerationJobStore.getState().cancelActiveJob()
    await vi.advanceTimersByTimeAsync(0)

    expect(useBatchNodeGenerationJobStore.getState().cancelRequested).toBe(false)
    expect(useBatchNodeGenerationJobStore.getState().isPolling).toBe(true)
    expect(toastManager.show).toHaveBeenCalledWith(
      expect.stringContaining('le lot continue'),
      'error',
      8000
    )
    useBatchNodeGenerationJobStore.getState().cancelActiveJob()
    expect(batchApi.cancelBatchGenerateFromNodesJob).toHaveBeenCalledTimes(2)
  })

  it('un 404 (lot expiré) est définitif, avec un message explicite', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockRejectedValue({
      response: { status: 404 },
    })

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)

    const state = useBatchNodeGenerationJobStore.getState()
    expect(batchApi.getBatchGenerateFromNodesJob).toHaveBeenCalledTimes(1)
    expect(state.isPolling).toBe(false)
    expect(state.error).toMatch(/introuvable/)
    expect(readKeptLot()).toBeNull()
    expect(state.resumeKeptLot()).toBe(false)
  })

  it('déconnecté en cours de lot : le 404 de l’invité n’oublie pas le lot', async () => {
    vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockRejectedValue({ response: { status: 404 } })
    useAuthStore.setState({ user: { role: 'guest' } as ReturnType<typeof useAuthStore.getState>['user'] })

    useBatchNodeGenerationJobStore.getState().startPolling('job-1', { documentId: 'demo', label: 'demo' }, {}, {})
    await vi.advanceTimersByTimeAsync(0)
    useAuthStore.setState({ user: null })

    expect(readKeptLot()?.jobId).toBe('job-1')
    expect(toastManager.show).not.toHaveBeenCalled()
    expect(useBatchNodeGenerationJobStore.getState()).toMatchObject({ jobId: null, isPolling: false })
  })

  describe('suivi coupé, lot encore au serveur', () => {
    const failures: [string, unknown][] = [
      ['réseau absent plus longtemps que les relances', new Error('Network Error')],
      ['session expirée (401)', { response: { status: 401 } }],
      ['accès refusé (403)', { response: { status: 403 } }],
    ]
    const loseTrack = async (failure: unknown) => {
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockReset().mockRejectedValue(failure)
      useBatchNodeGenerationJobStore
        .getState()
        .startPolling('job-1', { documentId: 'demo', label: 'demo' }, { n0: ['a'] }, {})
      await vi.advanceTimersByTimeAsync(60_000)
      expect(useBatchNodeGenerationJobStore.getState()).toMatchObject({ status: 'error', isPolling: false })
      vi.mocked(batchApi.getBatchGenerateFromNodesJob).mockResolvedValue(
        jobStatus({ status: 'completed', report: partialReport })
      )
    }

    it.each(failures)('%s : la page rechargée retrouve ses répliques', async (_name, failure) => {
      await loseTrack(failure)

      useBatchNodeGenerationJobStore.setState({ jobId: null, dialogue: null, status: null, error: null, choiceKeys: {} })
      useBatchNodeGenerationJobStore.getState().resumeKeptLot()
      await vi.advanceTimersByTimeAsync(0)

      expect(useBatchNodeGenerationJobStore.getState()).toMatchObject({
        dialogue: { documentId: 'demo' },
        choiceKeys: { n0: ['a'] },
        pendingApplyReport: partialReport,
      })
    })

    it('le message le dit, et son bouton reprend le suivi sur place', async () => {
      await loseTrack(new Error('Network Error'))
      const [message, , , actions] = vi.mocked(toastManager.show).mock.calls.at(-1)!
      expect(message).toContain('ne sont pas perdues')

      actions![0].action()
      await vi.advanceTimersByTimeAsync(0)

      expect(useBatchNodeGenerationJobStore.getState().pendingApplyReport).toEqual(partialReport)
    })
  })

  it('un rapport en cours de pose reste gardé jusqu’à la fin', () => {
    const lot = { jobId: 'job-1', dialogue: { documentId: 'demo', label: 'demo' }, choiceKeys: {}, contexts: {} }
    keepLot({ ...lot, report: partialReport })
    const { resumeKeptLot, startApply, finishApply } = useBatchNodeGenerationJobStore.getState()
    resumeKeptLot()

    startApply()
    expect(readKeptLot()?.report).toEqual(partialReport)
    finishApply()
    expect(readKeptLot()).toBeNull()
    expect(useBatchNodeGenerationJobStore.getState()).toMatchObject({ pendingApplyReport: null, isApplying: false })
  })
})

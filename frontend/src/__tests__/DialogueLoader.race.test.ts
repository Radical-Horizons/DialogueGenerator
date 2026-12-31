import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import {
  consumePendingValidationFocus,
  setPendingValidationFocus,
} from '../utils/pendingValidationFocus'

const toastMock = vi.fn()

// Mocking documentsAPI to control timing
const getDocumentMock = vi.fn()
const getLayoutMock = vi.fn()
vi.mock('../api/documents', () => ({
  getDocument: (id: string) => getDocumentMock(id),
  getLayout: (id: string) => getLayoutMock(id),
  putLayout: () => Promise.resolve({ revision: 2 }),
  putDocument: () => Promise.resolve({ revision: 2 }),
}))

const validateGraphMock = vi.fn()
vi.mock('../api/graph', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/graph')>()),
  validateGraph: () => validateGraphMock(),
}))

describe('useDialogueLoader Race Conditions', () => {
  beforeEach(() => {
    toastMock.mockReset()
    getDocumentMock.mockReset()
    getLayoutMock.mockReset()
    validateGraphMock.mockReset().mockResolvedValue({ valid: true, errors: [], warnings: [] })
    useGraphStore.getState().resetGraph()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('ignores previous load result when a new load starts (cancellation via sequence)', async () => {
    // 1. Setup first load to be slow
    let resolveFirst!: (value: {
      document: { nodes: Array<{ id: string; line: string }> }
      revision: number
    }) => void
    const firstPromise = new Promise<{
      document: { nodes: Array<{ id: string; line: string }> }
      revision: number
    }>((resolve) => {
      resolveFirst = resolve
    })
    
    getDocumentMock.mockImplementation((id) => {
      if (id === 'first') return firstPromise
      return Promise.reject({ response: { status: 404 } })
    })
    getLayoutMock.mockImplementation(() => Promise.resolve({ layout: {}, revision: 1 }))

    // Start first load
    const { rerender } = renderHook(({ target }) => useDialogueLoader(toastMock, target), {
      initialProps: { target: 'first' },
    })
    await act(async () => {
      // Give some time for the effect to trigger and increment sequence
      await new Promise(r => setTimeout(r, 20))
    })

    // 2. Start second load immediately
    getDocumentMock.mockImplementation((id) => {
      if (id === 'second') {
        return Promise.resolve({
          document: { nodes: [{ id: 'node-second', line: 'Second' }] },
          revision: 1
        })
      }
      return Promise.reject({ response: { status: 404 } })
    })

    await act(async () => {
      rerender({ target: 'second' })
      // Give some time for the effect to trigger and increment sequence again
      await new Promise(r => setTimeout(r, 20))
    })

    // Wait for second load to finish
    await waitFor(() => {
      expect(useGraphStore.getState().documentId).toBe('second')
    })

    // 3. Resolve first load (stale)
    await act(async () => {
      resolveFirst({
        document: { nodes: [{ id: 'node-first', line: 'First' }] },
        revision: 1
      })
      // Wait a bit to ensure it doesn't overwrite
      await new Promise(r => setTimeout(r, 100))
    })

    // State should still be 'second'
    expect(useGraphStore.getState().documentId).toBe('second')
    expect(useGraphStore.getState().nodes[0].id).toBe('node-second')
  })

  it('chargement par l’adresse : le nœud fautif du rapport de validation est sélectionné, puis oublié', async () => {
    getDocumentMock.mockImplementation((id) =>
      id === 'korga'
        ? Promise.resolve({
            document: {
              nodes: [
                { id: 'START', line: 'Début' },
                { id: 'node-7', line: 'Fautif' },
              ],
            },
            revision: 1,
          })
        : Promise.reject({ response: { status: 404 } }),
    )
    getLayoutMock.mockImplementation(() => Promise.resolve({ layout: {}, revision: 1 }))
    setPendingValidationFocus('node-7')

    renderHook(() => useDialogueLoader(toastMock, 'korga'))

    await waitFor(() => expect(useGraphStore.getState().selectedNodeId).toBe('node-7'))
    expect(consumePendingValidationFocus()).toBeUndefined()
  })

  it('la dernière réplique travaillée est reprise, et reste mémorisée', async () => {
    window.localStorage.setItem('ui.lastReply.korga', 'node-7')
    getDocumentMock.mockResolvedValue({
      document: { nodes: [{ id: 'START', line: 'Début' }, { id: 'node-7', line: 'En cours' }] },
      revision: 1,
    })
    getLayoutMock.mockResolvedValue({ layout: {}, revision: 1 })

    renderHook(() => useDialogueLoader(toastMock, 'korga'))

    await waitFor(() => expect(useGraphStore.getState().selectedNodeId).toBe('node-7'))
    expect(window.localStorage.getItem('ui.lastReply.korga')).toBe('node-7')
    window.localStorage.removeItem('ui.lastReply.korga')
  })

  it('validation sans réponse : la scène est ouverte, son début sélectionné', async () => {
    getDocumentMock.mockResolvedValue({ document: { nodes: [{ id: 'START', line: 'Début' }] }, revision: 1 })
    getLayoutMock.mockResolvedValue({ layout: {}, revision: 1 })
    validateGraphMock.mockReturnValue(new Promise(() => {}))

    const { result } = renderHook(() => useDialogueLoader(toastMock, 'korga'))

    await waitFor(() => expect(validateGraphMock).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(result.current.isLoadingDialogue).toBe(false))
    expect(useGraphStore.getState().selectedNodeId).toBe('START')
  })

  it('la validation d’une scène quittée ne marque pas la suivante, aux mêmes ids', async () => {
    getDocumentMock.mockResolvedValue({ document: { nodes: [{ id: 'START', line: 'Début' }] }, revision: 1 })
    getLayoutMock.mockResolvedValue({ layout: {}, revision: 1 })
    let answerFirst!: (value: unknown) => void
    validateGraphMock.mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve }))

    const { rerender, result } = renderHook(({ target }) => useDialogueLoader(toastMock, target), {
      initialProps: { target: 'korga' },
    })
    await waitFor(() => expect(validateGraphMock).toHaveBeenCalledTimes(1))
    rerender({ target: 'taverne' })
    await waitFor(() => expect(validateGraphMock).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(result.current.isLoadingDialogue).toBe(false))

    const error = { type: 'missing_test', node_id: 'START', message: 'Test incomplet', severity: 'error' }
    await act(async () => answerFirst({ valid: false, errors: [error], warnings: [] }))
    expect(useGraphStore.getState().documentId).toBe('taverne')
    expect(useGraphStore.getState().validationErrors).toEqual([])
  })

  const openWithSlowValidation = async () => {
    getDocumentMock.mockResolvedValue({
      document: { nodes: [{ id: 'START', line: 'Début' }, { id: 'node-b', line: 'Suite' }] },
      revision: 1,
    })
    getLayoutMock.mockResolvedValue({ layout: {}, revision: 1 })
    let answer!: (value: unknown) => void
    validateGraphMock.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    const { result } = renderHook(() => useDialogueLoader(toastMock, 'korga'))
    await waitFor(() => expect(result.current.isLoadingDialogue).toBe(false))
    return (value: unknown) => act(async () => answer(value))
  }
  const missingTest = (nodeId: string) => ({ type: 'missing_test', node_id: nodeId, message: 'Test incomplet', severity: 'error' })
  const shownNodeIds = () => useGraphStore.getState().validationErrors.map((e) => e.node_id)

  it('validation lente : une réplique supprimée entre-temps ne revient pas dans les problèmes', async () => {
    const answer = await openWithSlowValidation()
    act(() => useGraphStore.getState().deleteNode('node-b'))

    await answer({ valid: false, errors: [missingTest('node-b'), missingTest('START')], warnings: [] })
    expect(shownNodeIds()).toEqual(['START'])
  })

  it('validation lente : elle ne remplace pas le résultat d’une vérification plus récente', async () => {
    const answer = await openWithSlowValidation()
    await act(() => useGraphStore.getState().validateGraph())

    await answer({ valid: false, errors: [missingTest('START')], warnings: [] })
    expect(shownNodeIds()).toEqual([])
  })
})

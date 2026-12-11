import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useGenerationStore } from '../store/generationStore'
import type { UnityDialogueMetadata } from '../types/api'

const toastMock = vi.fn()

function unityDialogueFixture(
  partial: Pick<UnityDialogueMetadata, 'filename'> & Partial<UnityDialogueMetadata>
): UnityDialogueMetadata {
  return {
    file_path: `/mock/${partial.filename}`,
    size_bytes: 0,
    modified_time: '2020-01-01T00:00:00Z',
    ...partial,
  }
}
const getUnityDialogueMock = vi.fn()

vi.mock('../api/unityDialogues', () => ({
  getUnityDialogue: (...args: unknown[]) => getUnityDialogueMock(...args),
}))

describe('useDialogueLoader', () => {
  beforeEach(() => {
    toastMock.mockReset()
    getUnityDialogueMock.mockReset()
    useGraphStore.getState().resetGraph()
    useGenerationStore.getState().clearTemplateSession()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initial state: no dialogue loaded', () => {
    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    expect(result.current.selectedDialogue).toBeNull()
    expect(result.current.isLoadingDialogue).toBe(false)
    expect(result.current.activeDialogueFilename).toBeNull()
    expect(result.current.hasActiveDialogue).toBe(false)
  })

  it('loads dialogue when selectedDialogue changes', async () => {
    const loadDialogueByDocumentIdMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    useGraphStore.setState({ loadDialogueByDocumentId: loadDialogueByDocumentIdMock, validateGraph: validateGraphMock })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'test.json',
          title: 'Test Dialogue',
          node_count: 0,
          edge_count: 0,
        })
      )
    })

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(loadDialogueByDocumentIdMock).toHaveBeenCalledWith('test')
    expect(validateGraphMock).toHaveBeenCalled()
  })

  it('clears template session when switching dialogue', async () => {
    useGenerationStore.getState().setAppliedTemplate('confrontation', 'Confrontation')
    useGenerationStore.getState().setContextDroppingRulesOverlay({
      rules_profile: 'strict',
      tolerance: null,
      mandatory_info: [],
      dialogue_type_overrides: {},
      schema_version: '1.0',
    })
    useGenerationStore.getState().setContextDroppingWarning('cas')

    const loadDialogueByDocumentIdMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    useGraphStore.setState({ loadDialogueByDocumentId: loadDialogueByDocumentIdMock, validateGraph: validateGraphMock })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'other.json',
          title: 'Other',
          node_count: 0,
          edge_count: 0,
        })
      )
    })

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(useGenerationStore.getState().appliedTemplateId).toBeNull()
    expect(useGenerationStore.getState().contextDroppingRulesOverlay).toBeNull()
    expect(useGenerationStore.getState().contextDroppingWarning).toBeNull()
  })

  it('shows error toast when load fails', async () => {
    const loadDialogueByDocumentIdMock = vi.fn().mockRejectedValue(new Error('Network error'))
    getUnityDialogueMock.mockRejectedValue(new Error('API error'))

    useGraphStore.setState({
      loadDialogueByDocumentId: loadDialogueByDocumentIdMock,
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'fail.json',
          title: 'Fail',
          node_count: 0,
          edge_count: 0,
        })
      )
    })

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(toastMock).toHaveBeenCalledWith(expect.any(String), 'error')
  })

  it('falls back to Unity raw JSON on missing_choice_id and toasts info', async () => {
    const missingChoiceIdError = {
      response: {
        status: 422,
        data: { error: { code: 'missing_choice_id', message: 'migrez' } },
      },
    }
    const loadDialogueByDocumentIdMock = vi.fn().mockRejectedValue(missingChoiceIdError)
    const loadDialogueFromRawJsonMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    getUnityDialogueMock.mockResolvedValue({
      json_content: JSON.stringify({
        schemaVersion: '1.1.0',
        nodes: [{ id: 'START', speaker: 'PNJ', line: 'Hello', choices: [] }],
      }),
    })
    useGraphStore.setState({
      loadDialogueByDocumentId: loadDialogueByDocumentIdMock,
      loadDialogueFromRawJson: loadDialogueFromRawJsonMock,
      validateGraph: validateGraphMock,
    })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'legacy.json',
          title: 'Legacy',
          node_count: 1,
          edge_count: 0,
        }),
      )
    })

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(getUnityDialogueMock).toHaveBeenCalledWith('legacy.json')
    expect(loadDialogueFromRawJsonMock).toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(expect.stringMatching(/identifiant stable/i), 'info')
    expect(toastMock.mock.calls.some((call) => call[1] === 'error')).toBe(false)
  })

  it('keeps the previous graph when load fails after missing_choice_id fallback', async () => {
    const keepNode = {
      id: 'KEEP',
      type: 'dialogueNode',
      position: { x: 0, y: 0 },
      data: { line: 'previous' },
    }
    useGraphStore.setState({
      nodes: [keepNode],
      edges: [],
      dialogueMetadata: { filename: 'prev.json', title: 'Prev', node_count: 1, edge_count: 0 },
    })

    const missingChoiceIdError = {
      response: {
        status: 422,
        data: { error: { code: 'missing_choice_id' } },
      },
    }
    useGraphStore.setState({
      loadDialogueByDocumentId: vi.fn().mockRejectedValue(missingChoiceIdError),
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })
    getUnityDialogueMock.mockRejectedValue(new Error('unity down'))

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'broken.json',
          title: 'Broken',
          node_count: 0,
          edge_count: 0,
        }),
      )
    })

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(useGraphStore.getState().nodes.some((n) => n.id === 'KEEP')).toBe(true)
    expect(toastMock).toHaveBeenCalledWith(expect.any(String), 'error')
  })

  it('autosave circuit breaker: attempts save when unsaved changes exist', async () => {
    const saveDialogueMock = vi.fn().mockRejectedValue(
      Object.assign(new Error('Forbidden'), { response: { status: 403 } })
    )
    useGraphStore.setState({
      saveDialogue: saveDialogueMock,
      hasUnsavedChanges: true,
      nodes: [
        { id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} },
      ],
      dialogueMetadata: { filename: 'dial.json', title: 'D', node_count: 1, edge_count: 0 },
      isLoading: false,
      isSaving: false,
      isGenerating: false,
    })

    renderHook(() => useDialogueLoader(toastMock, null))

    // The autosave is triggered by a useEffect debounced 100ms. Wait for it.
    await waitFor(
      () => {
        expect(saveDialogueMock).toHaveBeenCalled()
      },
      { timeout: 500 }
    )

    // After 4xx error, toast was called with autosave error message
    expect(
      toastMock.mock.calls.some(
        (call) =>
          typeof call[0] === 'string' &&
          call[0].includes('Sauvegarde automatique') &&
          call[1] === 'error'
      )
    ).toBe(true)
  })

  it('handleSave still calls saveDialogue when flush times out (best-effort persist)', async () => {
    vi.useFakeTimers()
    // Un formulaire monté qui ne confirme jamais.
    const unregister = useGraphViewStore.getState().registerFlushListener()
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    const saveDialogueMock = vi.fn().mockImplementation(async () => {
      await validateGraphMock()
      return { filename: 'd.json', node_count: 0, edge_count: 0 }
    })
    useGraphStore.setState({
      saveDialogue: saveDialogueMock,
      validateGraph: validateGraphMock,
      documentId: 'd',
      dialogueMetadata: {
        filename: 'd.json',
        title: 'D',
        node_count: 1,
        edge_count: 0,
      },
      nodes: [{ id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }],
      isLoading: false,
      isSaving: false,
      isGenerating: false,
      hasUnsavedChanges: false,
    })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    await act(async () => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'd.json',
          title: 'D',
          node_count: 1,
          edge_count: 0,
        })
      )
    })

    await act(async () => {
      const savePromise = result.current.handleSave()
      // FLUSH_WAIT_MS dans useDialogueLoader (5s) + marge
      await vi.advanceTimersByTimeAsync(6000)
      await savePromise
    })

    expect(saveDialogueMock).toHaveBeenCalled()
    expect(validateGraphMock).toHaveBeenCalled()
    expect(
      toastMock.mock.calls.some(
        (c) =>
          c[1] === 'success' &&
          typeof c[0] === 'string' &&
          c[0].includes('sauvegardé')
      )
    ).toBe(true)

    unregister()
    vi.useRealTimers()
  })

  describe('requestSave : flush attendu seulement si un formulaire écoute (20.9 lot C)', () => {
    function seedSavableDialogue() {
      const saveDialogueMock = vi.fn().mockResolvedValue({ filename: 'd.json', node_count: 1, edge_count: 0 })
      useGraphStore.setState({
        saveDialogue: saveDialogueMock,
        loadDialogueByDocumentId: vi.fn().mockResolvedValue(undefined),
        validateGraph: vi.fn().mockResolvedValue(undefined),
        documentId: 'd',
        dialogueMetadata: { filename: 'd.json', title: 'D', node_count: 1, edge_count: 0 },
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }],
        isLoading: false,
        isSaving: false,
        isGenerating: false,
        hasUnsavedChanges: false,
      })
      return saveDialogueMock
    }

    async function openDialogue(result: { current: ReturnType<typeof useDialogueLoader> }) {
      await act(async () => {
        result.current.setSelectedDialogue(
          unityDialogueFixture({ filename: 'd.json', title: 'D', node_count: 1, edge_count: 0 })
        )
      })
    }

    afterEach(() => {
      useGraphViewStore.getState().resetFlush()
      vi.useRealTimers()
    })

    it('aucun NodeEditorPanel (scène sans inspecteur) : PUT parti sans attendre ni demander de flush', async () => {
      vi.useFakeTimers()
      const saveDialogueMock = seedSavableDialogue()
      expect(useGraphViewStore.getState().flushListeners).toBe(0)
      const flushRequests: boolean[] = []
      const unsub = useGraphViewStore.subscribe((st) => {
        if (st.flushRequested) flushRequests.push(true)
      })
      const { result } = renderHook(() => useDialogueLoader(toastMock, null))
      await openDialogue(result)

      await act(async () => {
        useGraphViewStore.getState().requestSave()
        // Bien en deçà des 5 s d'attente du flush.
        await vi.advanceTimersByTimeAsync(50)
      })

      expect(saveDialogueMock).toHaveBeenCalledTimes(1)
      expect(flushRequests).toEqual([])
      unsub()
    })

    it('NodeEditorPanel monté : flush demandé, PUT seulement après la confirmation', async () => {
      vi.useFakeTimers()
      const saveDialogueMock = seedSavableDialogue()
      const unregister = useGraphViewStore.getState().registerFlushListener()
      const { result } = renderHook(() => useDialogueLoader(toastMock, null))
      await openDialogue(result)

      await act(async () => {
        useGraphViewStore.getState().requestSave()
        await vi.advanceTimersByTimeAsync(1000)
      })
      expect(useGraphViewStore.getState().flushRequested).toBe(true)
      expect(saveDialogueMock).not.toHaveBeenCalled()

      await act(async () => {
        useGraphViewStore.getState().confirmFlush()
        await vi.advanceTimersByTimeAsync(0)
      })
      expect(saveDialogueMock).toHaveBeenCalledTimes(1)
      unregister()
    })

    it('formulaire qui confirme avant que l’attente ne s’abonne : PUT aussitôt, sans le délai de 5 s', async () => {
      vi.useFakeTimers()
      const saveDialogueMock = seedSavableDialogue()
      const unregister = useGraphViewStore.getState().registerFlushListener()
      let confirmed = false
      const unsub = useGraphViewStore.subscribe((st) => {
        if (st.flushRequested && !confirmed) {
          confirmed = true
          useGraphViewStore.getState().confirmFlush()
        }
      })
      const { result } = renderHook(() => useDialogueLoader(toastMock, null))
      await openDialogue(result)

      await act(async () => {
        useGraphViewStore.getState().requestSave()
      })
      // Bien en deçà des 5 s d'attente du flush.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(50)
      })

      expect(confirmed).toBe(true)
      expect(saveDialogueMock).toHaveBeenCalledTimes(1)
      unsub()
      unregister()
    })
  })

  it('dispatches unity-dialogue-deleted and clears dialogue when matching', async () => {
    const loadDialogueByDocumentIdMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    const resetGraphMock = vi.fn()
    useGraphStore.setState({
      loadDialogueByDocumentId: loadDialogueByDocumentIdMock,
      validateGraph: validateGraphMock,
      resetGraph: resetGraphMock,
    })
    getUnityDialogueMock.mockResolvedValue({ json_content: '[]' })

    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      result.current.setSelectedDialogue(
        unityDialogueFixture({
          filename: 'will-delete.json',
          title: 'Will Delete',
          node_count: 0,
          edge_count: 0,
        })
      )
    })

    act(() => {
      useGraphViewStore.getState().notifyDialogueDeleted('will-delete.json')
    })

    expect(result.current.selectedDialogue).toBeNull()
    expect(resetGraphMock).toHaveBeenCalled()
  })

  describe('quitter la page (pas de sauvegarde manuelle)', () => {
    function fireBeforeUnload(): Event {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event
    }

    it("ne demande jamais confirmation, même si l'autosave n'a pas encore abouti", () => {
      const saveDialogueMock = vi.fn().mockResolvedValue({ filename: 'd.json' })
      useGraphStore.setState({ hasUnsavedChanges: true, saveDialogue: saveDialogueMock })
      const { unmount } = renderHook(() => useDialogueLoader(toastMock, null))

      expect(fireBeforeUnload().defaultPrevented).toBe(false)
      unmount()
    })

    it('enregistre en keepalive ce qui reste en quittant la page', async () => {
      const saveDialogueMock = vi.fn().mockResolvedValue({ filename: 'd.json' })
      useGraphStore.setState({
        hasUnsavedChanges: true,
        isLoading: false,
        isGenerating: false,
        saveDialogue: saveDialogueMock,
      })
      const { unmount } = renderHook(() => useDialogueLoader(toastMock, null))

      window.dispatchEvent(new Event('pagehide'))
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0))
      })

      expect(saveDialogueMock).toHaveBeenCalledWith({ keepalive: true })
      unmount()
    })
  })
})

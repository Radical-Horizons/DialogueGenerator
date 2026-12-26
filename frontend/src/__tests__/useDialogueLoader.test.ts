import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, cleanup, waitFor } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import type { UserResponse } from '../types/api'

const toastMock = vi.fn()

const routeTo = (id: string) => ({ normalizedDialogueId: id, decodedDialogueId: id })
const getUnityDialogueMock = vi.fn()

vi.mock('../api/unityDialogues', () => ({
  getUnityDialogue: (...args: unknown[]) => getUnityDialogueMock(...args),
}))

describe('useDialogueLoader', () => {
  beforeEach(() => {
    toastMock.mockReset()
    getUnityDialogueMock.mockReset()
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().clearTemplateSession()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('initial state: no dialogue loaded', () => {
    const { result } = renderHook(() => useDialogueLoader(toastMock, null))

    expect(result.current.isLoadingDialogue).toBe(false)
    expect(result.current.activeDialogueFilename).toBeNull()
    expect(result.current.hasActiveDialogue).toBe(false)
  })

  it('loads the dialogue of the address', async () => {
    const loadDialogueByDocumentIdMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    useGraphStore.setState({ loadDialogueByDocumentId: loadDialogueByDocumentIdMock, validateGraph: validateGraphMock })

    const target = routeTo('test')
    const { result } = renderHook(() => useDialogueLoader(toastMock, target))
    expect(result.current.isLoadingDialogue).toBe(true)

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(loadDialogueByDocumentIdMock).toHaveBeenCalledWith('test')
    expect(validateGraphMock).toHaveBeenCalled()
  })

  it('clears template session when switching dialogue', async () => {
    useTemplateSessionStore.getState().setAppliedTemplate('confrontation', 'Confrontation')
    useTemplateSessionStore.getState().setContextDroppingRulesOverlay({
      rules_profile: 'strict',
      tolerance: null,
      mandatory_info: [],
      dialogue_type_overrides: {},
      schema_version: '1.0',
    })
    useTemplateSessionStore.getState().setContextDroppingWarning('cas')

    const loadDialogueByDocumentIdMock = vi.fn().mockResolvedValue(undefined)
    const validateGraphMock = vi.fn().mockResolvedValue(undefined)
    useGraphStore.setState({ loadDialogueByDocumentId: loadDialogueByDocumentIdMock, validateGraph: validateGraphMock })

    const target = routeTo('other')
    const { result } = renderHook(() => useDialogueLoader(toastMock, target))
    expect(result.current.isLoadingDialogue).toBe(true)

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(useTemplateSessionStore.getState().appliedTemplateId).toBeNull()
    expect(useTemplateSessionStore.getState().contextDroppingRulesOverlay).toBeNull()
    expect(useTemplateSessionStore.getState().contextDroppingWarning).toBeNull()
  })

  it('shows error toast when load fails', async () => {
    const loadDialogueByDocumentIdMock = vi.fn().mockRejectedValue(new Error('Network error'))
    getUnityDialogueMock.mockRejectedValue(new Error('API error'))

    useGraphStore.setState({
      loadDialogueByDocumentId: loadDialogueByDocumentIdMock,
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })

    const target = routeTo('fail')
    const { result } = renderHook(() => useDialogueLoader(toastMock, target))
    expect(result.current.isLoadingDialogue).toBe(true)

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(toastMock).toHaveBeenCalledWith(expect.any(String), 'error')
  })

  it('document introuvable : repli sur le fichier brut, sans message', async () => {
    const notFoundError = { response: { status: 404 } }
    const loadDialogueByDocumentIdMock = vi.fn().mockRejectedValue(notFoundError)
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

    const target = routeTo('legacy')
    const { result } = renderHook(() => useDialogueLoader(toastMock, target))
    expect(result.current.isLoadingDialogue).toBe(true)

    await waitFor(() => {
      expect(result.current.isLoadingDialogue).toBe(false)
    })

    expect(getUnityDialogueMock).toHaveBeenCalledWith('legacy.json')
    expect(loadDialogueFromRawJsonMock).toHaveBeenCalled()
    expect(toastMock).not.toHaveBeenCalled()
  })

  it('garde le graphe d’avant quand le repli échoue aussi', async () => {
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

    const notFoundError = { response: { status: 404 } }
    useGraphStore.setState({
      loadDialogueByDocumentId: vi.fn().mockRejectedValue(notFoundError),
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })
    getUnityDialogueMock.mockRejectedValue(new Error('unity down'))

    const target = routeTo('broken')
    const { result } = renderHook(() => useDialogueLoader(toastMock, target))
    expect(result.current.isLoadingDialogue).toBe(true)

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

  it('requestSave : enregistre aussitôt et le dit', async () => {
    const saveDialogueMock = vi.fn().mockResolvedValue({ filename: 'd.json', node_count: 1, edge_count: 0 })
    useGraphStore.setState({
      saveDialogue: saveDialogueMock,
      documentId: 'd',
      dialogueMetadata: { filename: 'd.json', title: 'D', node_count: 1, edge_count: 0 },
      nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }],
      isLoading: false,
      isSaving: false,
      isGenerating: false,
      hasUnsavedChanges: false,
    })
    renderHook(() => useDialogueLoader(toastMock, null))

    await act(async () => useGraphViewStore.getState().requestSave())

    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
    expect(useGraphViewStore.getState().saveRequested).toBe(false)
    expect(toastMock).toHaveBeenCalledWith(expect.stringContaining('Dialogue sauvegardé'), 'success', 3000)
  })

  it('dialogue supprimé : la liste est relue ; le graphe ne se vide que si c’était le sien', () => {
    const resetGraphMock = vi.fn()
    useGraphStore.setState({ resetGraph: resetGraphMock, documentId: 'will-delete' })
    const events = { onActiveDialogueDeleted: vi.fn(), onDialogueListChanged: vi.fn() }
    renderHook(() => useDialogueLoader(toastMock, null, events))

    act(() => {
      useGraphViewStore.getState().notifyDialogueDeleted('autre.json')
    })
    expect(resetGraphMock).not.toHaveBeenCalled()
    expect(events.onActiveDialogueDeleted).not.toHaveBeenCalled()

    act(() => {
      useGraphViewStore.getState().notifyDialogueDeleted('will-delete.json')
    })
    expect(resetGraphMock).toHaveBeenCalled()
    expect(events.onActiveDialogueDeleted).toHaveBeenCalledOnce()
    expect(events.onDialogueListChanged).toHaveBeenCalledTimes(2)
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

  describe('le compte change, la scène déjà ouverte', () => {
    const account = (id: string, role: UserResponse['role'] = 'writer') =>
      useAuthStore.setState({ user: { id, username: id, role, is_active: true }, isAuthenticated: true })
    const saveDialogue = vi.fn()
    const load = vi.fn()

    /** Scène lue par ce compte, avec une saisie qui n'est pas partie. */
    function openedBy(loadedByUserId: string) {
      saveDialogue.mockReset().mockResolvedValue({ success: true, filename: 'forge' })
      load.mockReset().mockImplementation(async () => {
        useGraphStore.setState({
          loadedByUserId: useAuthStore.getState().user?.id ?? null,
          canEditDocument: true,
          hasUnsavedChanges: false,
        })
      })
      useGraphStore.setState({
        documentId: 'forge',
        dialogueMetadata: { title: 'Forge', node_count: 1, edge_count: 0, filename: 'forge' },
        canEditDocument: false,
        loadedByUserId,
        hasUnsavedChanges: false,
        loadDialogueByDocumentId: load,
        saveDialogue,
        validateGraph: vi.fn().mockResolvedValue(undefined),
      })
    }
    const target = routeTo('forge')
    const mount = () => renderHook(() => useDialogueLoader(toastMock, target))

    afterEach(() => {
      cleanup()
      useAuthStore.setState({ user: null, isAuthenticated: false })
    })

    it('ouverte en invité puis connexion : relue avec les droits du compte, une seule fois', async () => {
      openedBy('guest')
      account('guest', 'guest')
      const { result } = mount()
      expect(load).not.toHaveBeenCalled()

      act(() => account('marc'))
      await waitFor(() => expect(load).toHaveBeenCalledExactlyOnceWith('forge'))
      await waitFor(() => expect(result.current.isLoadingDialogue).toBe(false))
      expect(useGraphStore.getState().canEditDocument).toBe(true)
      expect(load).toHaveBeenCalledTimes(1)
    })

    it('un autre compte se connecte : la saisie du précédent n’est pas enregistrée en son nom', async () => {
      openedBy('ana')
      useGraphStore.setState({ hasUnsavedChanges: true })
      account('marc')
      mount()
      await waitFor(() => expect(load).toHaveBeenCalledExactlyOnceWith('forge'))
      expect(saveDialogue).not.toHaveBeenCalled()
    })

    it('le même compte revient après une déconnexion : sa saisie en cours reste là', async () => {
      openedBy('marc')
      useGraphStore.setState({ hasUnsavedChanges: true })
      account('guest', 'guest')
      mount()
      act(() => account('marc'))
      await act(async () => {})
      expect(load).not.toHaveBeenCalled()
      expect(useGraphStore.getState().hasUnsavedChanges).toBe(true)
    })
  })
})

/**
 * Stabilité du chargeur : relances d'autosave bornées, dialogue supprimé, URL qui reste sur
 * le dialogue affiché.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { AUTOSAVE_TYPING_MAX_MS, AUTOSAVE_TYPING_PAUSE_MS, useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { useGraphViewStore } from '../store/graphViewStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'
import { DELETED_DIALOGUE_MESSAGE } from '../utils/documentSaveErrors'

const toastMock = vi.fn()

type SaveDialogue = ReturnType<typeof useGraphStore.getState>['saveDialogue']

function dirtyDialogueState(saveDialogue: unknown) {
  openScene({
    saveDialogue: saveDialogue as SaveDialogue,
    hasUnsavedChanges: true,
    nodes: [{ id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }],
    edges: [],
    dialogueMetadata: { filename: 'dial.json', title: 'D', node_count: 1, edge_count: 0 },
    isLoading: false,
    isSaving: false,
    isGenerating: false,
  })
}

function httpError(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status } })
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

/** Laisse React rejouer ses effets entre deux pas, comme le ferait le navigateur. */
async function advanceInSteps(ms: number, step = 500) {
  for (let elapsed = 0; elapsed < ms; elapsed += step) {
    await advance(step)
  }
}

describe('useDialogueLoader — stabilité', () => {
  beforeEach(() => {
    toastMock.mockReset()
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().clearTemplateSession()
    useGraphViewStore.setState({ routeDialogueRevert: null })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  describe('frappe', () => {
    /** Champ réel : l'écriture au store part de son événement `input`, comme dans l'app. */
    function openField() {
      const field = document.body.appendChild(document.createElement('textarea'))
      field.addEventListener('input', () => {
        useGraphStore.getState().updateNode('n1', { data: { line: field.value } })
      })
      field.focus()
      return (text: string) =>
        act(() => {
          field.value += text
          field.dispatchEvent(new Event('input', { bubbles: true }))
        })
    }
    const start = async () => {
      vi.useFakeTimers()
      const save = vi.fn(async () => {
        useGraphStore.setState({ hasUnsavedChanges: false })
        return { success: true, filename: 'dial' }
      })
      dirtyDialogueState(save)
      useGraphStore.setState({ hasUnsavedChanges: false })
      renderHook(() => useDialogueLoader(toastMock, null))
      return { save, type: openField() }
    }
    afterEach(() => document.querySelectorAll('textarea').forEach((field) => field.remove()))

    it('un seul envoi, après la pause', async () => {
      const { save, type } = await start()
      for (const letter of 'bonsoir') {
        type(letter)
        await advance(130)
      }
      expect(save).not.toHaveBeenCalled()
      await advance(AUTOSAVE_TYPING_PAUSE_MS)
      expect(save).toHaveBeenCalledTimes(1)
    })

    it('sans pause : un envoi toutes les 3 s', async () => {
      const { save, type } = await start()
      for (let elapsed = 0; elapsed < 2 * AUTOSAVE_TYPING_MAX_MS; elapsed += 100) {
        type('a')
        await advance(100)
      }
      expect(save).toHaveBeenCalledTimes(2)
    })

    it('un geste pendant la frappe part avec elle, sans attendre la pause', async () => {
      const { save, type } = await start()
      type('b')
      act(() => useGraphStore.getState().updateNode('n1', { data: { title: 'Relié' } }))
      type('o')
      await advance(60)
      expect(save).toHaveBeenCalledTimes(1)
    })

    it('quitter le champ envoie aussitôt', async () => {
      const { save, type } = await start()
      type('b')
      act(() => (document.activeElement as HTMLElement).blur())
      await advance(0)
      expect(save).toHaveBeenCalledTimes(1)
    })
  })

  it("hors frappe, chaque changement repousse l'envoi de 50 ms, un résultat de validation non", async () => {
    vi.useFakeTimers()
    const saveDialogueMock = vi.fn().mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)
    renderHook(() => useDialogueLoader(toastMock, null))
    await advance(40)

    act(() => useGraphStore.getState().updateNode('n1', { data: { line: 'Bonsoir' } }))
    await advance(40)
    expect(saveDialogueMock).not.toHaveBeenCalled()

    act(() => useGraphStore.setState({ validationErrors: [] }))
    await advance(10)
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
  })

  it("rien ne part après le démontage, même si un envoi en vol échoue ensuite", async () => {
    vi.useFakeTimers()
    const inFlight: Array<(error: unknown) => void> = []
    const saveDialogueMock = vi.fn(() => new Promise((_resolve, reject) => inFlight.push(reject)))
    dirtyDialogueState(saveDialogueMock)
    const { unmount } = renderHook(() => useDialogueLoader(toastMock, null))
    await advance(60)
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)

    unmount()
    await advance(0)
    const sentAtUnmount = saveDialogueMock.mock.calls.length
    inFlight.forEach((fail) => fail(httpError(503)))
    await advance(10_000)
    expect(saveDialogueMock).toHaveBeenCalledTimes(sentAtUnmount)
  })

  it.each([
    ['400 de validation', httpError(400)],
    ['403 lecture seule', httpError(403)],
    ['erreur locale sans statut', new Error('Aucun document canonique chargé')],
  ])('%s : pas de relance temporisée, relance à la prochaine modification', async (_label, error) => {
    vi.useFakeTimers()
    const saveDialogueMock = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)
    renderHook(() => useDialogueLoader(toastMock, null))

    await advance(100)
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
    await advanceInSteps(60_000)
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)

    act(() => {
      useGraphStore.setState((s) => ({ clientSeq: s.clientSeq + 1 }))
    })
    await advance(100)
    expect(saveDialogueMock).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['503', httpError(503)],
    ['409', httpError(409)],
    ['réseau', Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })],
  ])('erreur passagère %s : relance temporisée sans nouvelle modification', async (_label, error) => {
    vi.useFakeTimers()
    const saveDialogueMock = vi
      .fn()
      .mockRejectedValueOnce(error)
      .mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)
    renderHook(() => useDialogueLoader(toastMock, null))

    await advanceInSteps(4_000)
    expect(saveDialogueMock).toHaveBeenCalledTimes(2)
  })

  it('dialogue supprimé (404) : message explicite, pas de relance', async () => {
    vi.useFakeTimers()
    const saveDialogueMock = vi.fn().mockRejectedValue(httpError(404))
    dirtyDialogueState(saveDialogueMock)
    renderHook(() => useDialogueLoader(toastMock, null))

    await advanceInSteps(30_000)

    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
    expect(toastMock).toHaveBeenCalledWith(DELETED_DIALOGUE_MESSAGE, 'error', undefined, undefined, { silent: true })
  })

  it('suppression du dialogue ouvert : le graphe est vidé', async () => {
    dirtyDialogueState(vi.fn().mockResolvedValue({ success: true, filename: 'dial' }))
    useGraphStore.setState({ hasUnsavedChanges: false })
    renderHook(() => useDialogueLoader(toastMock, null))

    act(() => {
      useGraphViewStore.getState().notifyDialogueDeleted('dial.json')
    })

    await waitFor(() => expect(useGraphStore.getState().dialogueMetadata.filename).toBeFalsy())
  })

  it("changement par l'URL refusé faute de sauvegarde : l'URL revient sur le dialogue affiché", async () => {
    const saveDialogueMock = vi.fn().mockRejectedValue(httpError(500))
    const loadMock = vi.fn()
    dirtyDialogueState(saveDialogueMock)
    useGraphStore.setState({ loadDialogueByDocumentId: loadMock })

    renderHook(() => useDialogueLoader(toastMock, 'autre'))

    await waitFor(() =>
      expect(useGraphViewStore.getState().routeDialogueRevert).toBe('dial.json'),
    )
    expect(loadMock).not.toHaveBeenCalled()
    expect(toastMock).toHaveBeenCalledWith(
      "Scène non enregistrée, l'autre n'a pas été ouverte : le serveur a rencontré une erreur.",
      'error',
    )
  })
})

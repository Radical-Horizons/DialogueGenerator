/**
 * Autosave fiable : relance après le délai de blocage, déclenchement sur tout état sale,
 * sauvegarde avant de changer de dialogue par l'URL, sauvegarde immédiate en quittant la page.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { toastManager } from '../store/toastStore'
import { useGraphStore } from '../store/graphStore'
import { useTemplateSessionStore } from '../store/templateSessionStore'

vi.mock('../api/unityDialogues', () => ({
  getUnityDialogue: vi.fn(),
}))

const toastMock = vi.fn()

type SaveDialogue = ReturnType<typeof useGraphStore.getState>['saveDialogue']

function dirtyDialogueState(saveDialogue: unknown) {
  useGraphStore.setState({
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

describe('useDialogueLoader — autosave fiable', () => {
  beforeEach(() => {
    toastMock.mockReset()
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().clearTemplateSession()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('erreur serveur passagère : relance à la fin du délai de blocage, sans attendre une nouvelle édition', async () => {
    vi.useFakeTimers()
    const saveDialogueMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Unavailable'), { response: { status: 503 } }))
      .mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)

    renderHook(() => useDialogueLoader(toastMock, null))

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_500)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(2)
  })

  it('coupure réseau : relance sans toast (story 18.8 : l’indicateur dit « hors ligne »), 5xx : toast', async () => {
    vi.useFakeTimers()
    const saveDialogueMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }))
      .mockRejectedValueOnce(Object.assign(new Error('Unavailable'), { response: { status: 503 } }))
      .mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)

    renderHook(() => useDialogueLoader(toastMock, null))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
    expect(toastMock).not.toHaveBeenCalled()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_500)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(2)
    expect(toastMock).toHaveBeenCalledTimes(1)
  })

  it("déclenche l'autosave sur toute édition (arêtes, flags…), pas seulement sur les nœuds", async () => {
    vi.useFakeTimers()
    const saveDialogueMock = vi.fn().mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)

    renderHook(() => useDialogueLoader(toastMock, null))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)

    act(() => {
      useGraphStore.setState((s) => ({
        edges: [{ id: 'e1', source: 'n1', target: 'n1' }],
        clientSeq: s.clientSeq + 1,
      }))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(2)
  })

  it("sauvegarde le dialogue courant avant d'en charger un autre par l'URL", async () => {
    const calls: string[] = []
    const saveDialogueMock = vi.fn(async () => {
      calls.push('save')
      return { success: true, filename: 'dial' }
    })
    const loadMock = vi.fn(async (id: string) => {
      calls.push(`load:${id}`)
      useGraphStore.setState({
        dialogueMetadata: { filename: id, title: id, node_count: 1, edge_count: 0 },
      })
    })
    dirtyDialogueState(saveDialogueMock)
    useGraphStore.setState({
      isSaving: true,
      loadDialogueByDocumentId: loadMock,
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })

    const routeTarget = { normalizedDialogueId: 'autre', decodedDialogueId: 'autre' }
    renderHook(() => useDialogueLoader(toastMock, routeTarget))

    // Le PUT en vol finit d'abord (story 20.27 lot B) : la saisie faite pendant lui part ensuite.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    expect(saveDialogueMock).not.toHaveBeenCalled()
    act(() => {
      useGraphStore.setState({ isSaving: false })
    })

    await waitFor(() => expect(loadMock).toHaveBeenCalled())
    expect(calls[0]).toBe('save')
    expect(calls[1]).toBe('load:autre')
  })

  it('en quittant la page, la sauvegarde keepalive part immédiatement', () => {
    const saveDialogueMock = vi.fn().mockResolvedValue({ success: true, filename: 'dial' })
    dirtyDialogueState(saveDialogueMock)
    useGraphStore.setState({ isSaving: true })
    const { unmount } = renderHook(() => useDialogueLoader(toastMock, null))

    window.dispatchEvent(new Event('pagehide'))

    expect(saveDialogueMock).toHaveBeenCalledWith({ keepalive: true })
    unmount()
  })

  const QUIET = { collided: [], collidedHeader: [], restored: [] }
  const COLLISION = { ...QUIET, collided: ['n1'] }

  /** Un enregistrement par réponse, une minute au plus de l'un à l'autre. */
  async function saveMerging(merges: object[], everyMs = 1000) {
    vi.useFakeTimers()
    const saveDialogueMock = vi.fn()
    for (const merge of merges) {
      saveDialogueMock.mockResolvedValueOnce({ success: true, filename: 'dial.json', title: 'Atelier', merge })
    }
    dirtyDialogueState(saveDialogueMock)
    renderHook(() => useDialogueLoader(toastMock, null))
    for (let sent = 0; sent < merges.length; sent += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(everyMs)
        useGraphStore.setState((s) => ({ clientSeq: s.clientSeq + 1 }))
      })
    }
    expect(saveDialogueMock).toHaveBeenCalledTimes(merges.length)
  }

  it('versions réunies dans la scène : annonce mono dans sa région, qui dit s’il y a un texte à relire', async () => {
    const unregister = toastManager.registerSceneRegion()
    await saveMerging([QUIET, COLLISION])
    unregister()

    const inScene = ['info', undefined, undefined, { placement: 'scene', mono: true }]
    expect(toastMock.mock.calls).toEqual([
      ['SCÈNE MODIFIÉE AILLEURS\nLES DEUX VERSIONS SONT RÉUNIES', ...inScene],
      [
        'SCÈNE MODIFIÉE AILLEURS\nÉCRIT DES DEUX CÔTÉS : 1 RÉPLIQUE\nVOTRE TEXTE RESTE · L’AUTRE EST DANS VERSIONS',
        ...inScene,
      ],
    ])
  })

  it('écrire à deux ne répète pas l’annonce d’une fusion sans rien à relire', async () => {
    await saveMerging([QUIET, QUIET, QUIET])
    expect(toastMock).toHaveBeenCalledTimes(1)
  })

  it('scène quittée avant la réponse : toast ordinaire, qui la nomme', async () => {
    expect(toastManager.hasSceneRegion()).toBe(false)
    await saveMerging([COLLISION])
    expect(toastMock).toHaveBeenCalledWith(
      '« Atelier » avait été modifiée ailleurs : les deux versions sont réunies. Écrit des deux côtés : 1 réplique. Votre texte reste, l’autre est dans Versions.',
      'info',
    )
  })

  it('autre scène ouverte avant la réponse : l’annonce ne va pas dans la sienne', async () => {
    const unregister = toastManager.registerSceneRegion()
    vi.useFakeTimers()
    let answer!: (response: unknown) => void
    dirtyDialogueState(vi.fn(() => new Promise((resolve) => { answer = resolve })))
    renderHook(() => useDialogueLoader(toastMock, null))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
      useGraphStore.setState({
        documentId: 'autre',
        dialogueMetadata: { filename: 'autre', title: 'A', node_count: 1, edge_count: 0 },
      })
      answer({ success: true, filename: 'dial.json', title: 'Atelier', merge: QUIET })
    })
    unregister()
    expect(toastMock).toHaveBeenCalledWith(
      '« Atelier » avait été modifiée ailleurs : les deux versions sont réunies.',
      'info',
    )
  })
})

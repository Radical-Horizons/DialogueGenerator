/**
 * Quitter une scène (Fiches, Usage, Générer, Éditer, Profils d'auteur… : palette, liens, retour arrière)
 * démonte `GraphEditor` et son `useDialogueLoader`. Ce qui n'est pas encore parti au serveur doit
 * s'enregistrer en partant, quel que soit le chemin de sortie (report de la revue de 20.27 lot A).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useDialogueLoader } from '../hooks/useDialogueLoader'
import { useGraphStore } from '../store/graphStore'
import { IN_FLIGHT_SAVE_WAIT_MS } from '../store/utils/saveGraphBeforeLeaving'
import { useTemplateSessionStore } from '../store/templateSessionStore'

vi.mock('../api/unityDialogues', () => ({
  getUnityDialogue: vi.fn(),
}))

type SaveDialogue = ReturnType<typeof useGraphStore.getState>['saveDialogue']

function dirtyScene(saveDialogue: unknown, extra: Partial<ReturnType<typeof useGraphStore.getState>> = {}) {
  useGraphStore.setState({
    saveDialogue: saveDialogue as SaveDialogue,
    hasUnsavedChanges: true,
    clientSeq: 7,
    nodes: [{ id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} }],
    edges: [],
    dialogueMetadata: { filename: 'scene.json', title: 'Scène', node_count: 1, edge_count: 0 },
    isLoading: false,
    isSaving: false,
    isGenerating: false,
    ...extra,
  })
}

async function flushTicks() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('useDialogueLoader — quitter la scène enregistre ce qui reste', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
    useTemplateSessionStore.getState().clearTemplateSession()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const savedOnce = () =>
    vi.fn().mockImplementation(async () => {
      useGraphStore.setState({ hasUnsavedChanges: false })
      return { success: true, filename: 'scene' }
    })

  it("une frappe dans la fenêtre d'autosave (50 ms) part au serveur quand on quitte la scène", async () => {
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock)
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))

    // CTRL+K › Fiches avant que le minuteur d'autosave ne parte.
    unmount()
    await flushTicks()

    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
  })

  it('une frappe pendant un enregistrement en vol part une fois, après lui seulement', async () => {
    const saveDialogueMock = savedOnce()
    // Un PUT est en vol (isSaving) et l'auteur a encore écrit : l'autosave attend sa fin.
    dirtyScene(saveDialogueMock, { isSaving: true })
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))
    await flushTicks()

    unmount()
    await flushTicks()
    expect(saveDialogueMock).not.toHaveBeenCalled()

    await act(async () => {
      useGraphStore.setState({ isSaving: false })
    })
    await flushTicks()
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
  })

  it('rien à enregistrer : aucun PUT en partant', async () => {
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock, { hasUnsavedChanges: false })
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))
    unmount()
    await flushTicks()
    expect(saveDialogueMock).not.toHaveBeenCalled()
  })

  it('graphe vide jamais modifié, ou document en suppression : aucun PUT', async () => {
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock, { nodes: [] })
    const first = renderHook(() => useDialogueLoader(vi.fn(), null))
    first.unmount()
    await flushTicks()

    dirtyScene(saveDialogueMock, { isDeletingDocument: true })
    const second = renderHook(() => useDialogueLoader(vi.fn(), null))
    second.unmount()
    await flushTicks()
    expect(saveDialogueMock).not.toHaveBeenCalled()
  })

  it('un autre dialogue ouvert entre-temps : celui qu’on a quitté ne s’écrit pas sur lui', async () => {
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock, { isSaving: true })
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))
    unmount()
    await act(async () => {
      useGraphStore.setState((s) => ({
        activeLoadSeq: s.activeLoadSeq + 1,
        dialogueMetadata: { filename: 'autre.json', title: 'Autre', node_count: 1, edge_count: 0 },
        isSaving: false,
      }))
    })
    await flushTicks()
    expect(saveDialogueMock).not.toHaveBeenCalled()
  })

  it('PUT en vol qui ne finit jamais : on enregistre au bout de IN_FLIGHT_SAVE_WAIT_MS', async () => {
    vi.useFakeTimers()
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock, { isSaving: true })
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))
    unmount()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(IN_FLIGHT_SAVE_WAIT_MS - 100)
    })
    expect(saveDialogueMock).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
  })

  it('génération en cours : ses nœuds arrivés après le départ s’enregistrent à sa fin', async () => {
    const saveDialogueMock = savedOnce()
    dirtyScene(saveDialogueMock, { isGenerating: true, hasUnsavedChanges: false })
    const { unmount } = renderHook(() => useDialogueLoader(vi.fn(), null))
    unmount()
    await flushTicks()
    expect(saveDialogueMock).not.toHaveBeenCalled()

    await act(async () => {
      useGraphStore.setState((s) => ({ isGenerating: false, hasUnsavedChanges: true, clientSeq: s.clientSeq + 1 }))
    })
    await flushTicks()
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
  })

  it('échec en partant : dit par un toast (l’indicateur de la scène est démonté)', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const toast = vi.fn()
    const saveDialogueMock = vi.fn().mockRejectedValue(new Error('Serveur indisponible'))
    dirtyScene(saveDialogueMock, { isSaving: true })
    const { unmount } = renderHook(() => useDialogueLoader(toast, null))
    unmount()
    await act(async () => {
      useGraphStore.setState({ isSaving: false })
    })
    await flushTicks()
    expect(saveDialogueMock).toHaveBeenCalledTimes(1)
    expect(toast).toHaveBeenCalledWith('Sauvegarde automatique échouée: Serveur indisponible', 'error')
  })
})

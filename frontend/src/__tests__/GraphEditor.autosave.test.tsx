import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Node, Edge } from 'reactflow'
import { GraphEditor } from '../components/graph/GraphEditor'
import { useGraphStore, type GraphState } from '../store/graphStore'
import type { SaveGraphResponse } from '../types/graph'

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

// Mock composants lourds / non pertinents pour l'autosave
vi.mock('../components/graph/GraphCanvas', () => ({
  GraphCanvas: () => React.createElement('div', { 'data-testid': 'graph-canvas' }),
}))

vi.mock('../utils/graphExport', () => ({
  exportGraphToPNG: vi.fn(),
  exportGraphToSVG: vi.fn(),
}))

vi.mock('../hooks/useKeyboardShortcuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useKeyboardShortcuts')>()),
  useKeyboardShortcuts: () => undefined,
}))

// Mock API documents : 404 axios-like pour basculer sur getUnityDialogue + loadDialogueFromRawJson.
vi.mock('../api/documents', () => ({
  getDocument: vi.fn().mockRejectedValue({ response: { status: 404 } }),
  getLayout: vi.fn().mockRejectedValue({ response: { status: 404 } }),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
}))

// Mock API unityDialogues : json_content doit être une chaîne JSON (type API).
vi.mock('../api/unityDialogues', () => ({
  getUnityDialogue: vi.fn().mockResolvedValue({
    json_content: JSON.stringify([
      { id: 'START', speaker: 'PNJ', line: 'Hello', choices: [] },
      { id: 'END', line: '' },
    ]),
  }),
}))

// Un journal illisible se relit sans fin, exprès : sous minuteries simulées, `runAllTimersAsync` n'en sort
// pas dès que l'échec arrive pendant qu'il tourne, donc selon la charge du poste.
vi.mock('../api/editJournal', () => ({
  getEditJournal: vi.fn().mockResolvedValue({ journal: { entries: {} }, revision: 1 }),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue(null),
}))
vi.mock('../api/costs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/costs')>()),
  getBudget: vi.fn(() => new Promise(() => {})),
}))
vi.mock('../api/dialogues', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/dialogues')>()),
  estimateTokens: vi.fn(() => new Promise(() => {})),
}))

/** Un appel oublié ci-dessus échoue ici à chaque fois, au lieu d'échouer un jour sur un poste chargé. */
const network = vi.hoisted(() => ({ calls: [] as string[] }))
vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  const refuse = (method: string) => (url: string) => {
    network.calls.push(`${method} ${url}`)
    return Promise.reject(new Error(`Appel réseau non simulé : ${method} ${url}`))
  }
  Object.assign(actual.default, {
    get: refuse('GET'),
    post: refuse('POST'),
    put: refuse('PUT'),
    delete: refuse('DELETE'),
  })
  return actual
})

describe('GraphEditor autosave (ADR-006)', () => {
  beforeEach(() => {
    network.calls.length = 0
    vi.useFakeTimers()
    // Reset store à un état minimal et contrôlé : un dialogue déjà chargé ne serait pas relu.
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({
      nodes: [
        { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'PNJ', line: 'Hello', choices: [] } },
        { id: 'END', type: 'endNode', position: { x: 0, y: 150 }, data: { id: 'END', line: '' } },
      ] satisfies Node[],
      edges: [] satisfies Edge[],
      isLoading: false,
      isSaving: false,
      isGenerating: false,
      hasUnsavedChanges: true,
      lastSaveError: null,
    } satisfies Partial<GraphState>)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    expect(network.calls).toEqual([])
  })

  it('déclenche saveDialogue automatiquement quand hasUnsavedChanges=true et dialogue ouvert', async () => {
    const saveDialogueMock: GraphState['saveDialogue'] = vi
      .fn()
      .mockResolvedValue({ success: true, filename: 'doc' } as SaveGraphResponse)
    const validateGraphMock: GraphState['validateGraph'] = vi.fn().mockResolvedValue(undefined)

    useGraphStore.setState({
      saveDialogue: saveDialogueMock,
      validateGraph: validateGraphMock,
      // Empêcher l'effet autosave de sortir prématurément
      isLoading: false,
      isSaving: false,
      isGenerating: false,
      hasUnsavedChanges: true,
    } satisfies Partial<GraphState>)

    const queryClient = makeQueryClient()
    render(
      React.createElement(QueryClientProvider, { client: queryClient },
        React.createElement(GraphEditor, { routeDialogueId: 'Dialogue_Unity', onShowGraphView: () => {} })
      )
    )

    // Laisse la chaîne getDocument 404 → getUnityDialogue → loadDialogueFromRawJson se résoudre.
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await vi.runAllTimersAsync()
    })

    const afterLoad = useGraphStore.getState()
    expect(afterLoad.nodes.length).toBeGreaterThan(0)
    expect(afterLoad.documentId).toBeTruthy()

    // applyLoadResult remet hasUnsavedChanges à false après chargement : pour tester l’autosave,
    // on simule une édition post-chargement (scénario réel).
    await act(async () => {
      useGraphStore.setState({ hasUnsavedChanges: true })
    })

    // Effet autosave : setTimeout ~50 ms (ADR-006).
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })

    expect(saveDialogueMock).toHaveBeenCalled()
  })

  it('un dialogue sans réplique propose la première, jusqu’à ce qu’elle existe', async () => {
    useGraphStore.setState({
      saveDialogue: vi.fn().mockResolvedValue({ success: true, filename: 'doc' }),
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })
    const { queryByRole } = render(
      React.createElement(QueryClientProvider, { client: makeQueryClient() },
        React.createElement(GraphEditor, { routeDialogueId: 'Dialogue_Unity', onShowGraphView: () => {} })
      )
    )
    await act(async () => {
      await vi.runAllTimersAsync()
    })
    const slot = () => queryByRole('region', { name: 'Première réplique à écrire' })

    await act(async () => {
      useGraphStore.setState({ nodes: [], edges: [], hasUnsavedChanges: false })
    })
    expect(slot()).toBeInTheDocument()

    await act(async () => {
      useGraphStore.setState({
        nodes: [{ id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { id: 'START', speaker: 'PNJ', line: '', choices: [] } }],
      })
    })
    expect(slot()).not.toBeInTheDocument()
  })

  it('un dialogue sans nœud s’enregistre quand sa fiche de scène change, et seulement alors', async () => {
    const saveDialogueMock: GraphState['saveDialogue'] = vi
      .fn()
      .mockResolvedValue({ success: true, filename: 'doc' } as SaveGraphResponse)
    useGraphStore.setState({
      saveDialogue: saveDialogueMock,
      validateGraph: vi.fn().mockResolvedValue(undefined),
    })

    render(
      React.createElement(QueryClientProvider, { client: makeQueryClient() },
        React.createElement(GraphEditor, { routeDialogueId: 'Dialogue_Unity', onShowGraphView: () => {} })
      )
    )
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await vi.runAllTimersAsync()
    })
    // Le chargement enregistre d'abord ce qui restait en attente : hors sujet ici.
    vi.mocked(saveDialogueMock).mockClear()

    // Écriture puis avance dans deux `act` : l'effet doit avoir armé son minuteur.
    await act(async () => {
      useGraphStore.setState({ nodes: [], edges: [], hasUnsavedChanges: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    expect(saveDialogueMock).not.toHaveBeenCalled()

    await act(async () => {
      useGraphStore.setState({ sceneDirty: true })
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250)
    })
    expect(saveDialogueMock).toHaveBeenCalled()
  })
})


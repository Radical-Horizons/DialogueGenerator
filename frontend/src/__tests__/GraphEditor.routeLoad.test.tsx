import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { GraphEditor } from '../components/graph/GraphEditor'
import { useGraphStore } from '../store/graphStore'
import { previewUnityDialogueExport } from '../api/dialogues'
import { getDocument, getLayout } from '../api/documents'
import { validateGraph } from '../api/graph'
import { renderedExport } from '../testFixtures/unityExport'

const { toastMock } = vi.hoisted(() => ({ toastMock: vi.fn() }))

vi.mock('../components/graph/GraphCanvas', () => ({
  GraphCanvas: () => React.createElement('div', { 'data-testid': 'graph-canvas' }),
}))

vi.mock('../components/usage/DialogueCostBreakdown', () => ({
  DialogueCostBreakdown: () => null,
}))

vi.mock('../components/shared', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    useToast: () => toastMock,
    ConfirmDialog: () => null,
  }
})

vi.mock('../utils/graphExport', () => ({
  exportGraphToPNG: vi.fn(),
  exportGraphToSVG: vi.fn(),
}))

vi.mock('../hooks/useKeyboardShortcuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useKeyboardShortcuts')>()),
  useKeyboardShortcuts: () => undefined,
}))

vi.mock('../api/unityDialogues', () => ({
  listUnityDialogues: vi.fn().mockResolvedValue({ dialogues: [], total: 0 }),
  deleteUnityDialogue: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../api/documents', () => ({
  getDocument: vi.fn().mockRejectedValue(new Error('no document')),
  getLayout: vi.fn().mockRejectedValue(new Error('no layout')),
  putDocument: vi.fn().mockResolvedValue({ revision: 2 }),
  putLayout: vi.fn().mockResolvedValue({ revision: 2 }),
}))

vi.mock('../api/dialogues', () => ({
  previewUnityDialogueExport: vi.fn(),
  validateDocumentSchema: vi.fn(),
}))

vi.mock('../api/graph', () => ({
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function renderGraphEditor(props?: Partial<React.ComponentProps<typeof GraphEditor>>) {
  const queryClient = makeQueryClient()
  return render(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(MemoryRouter, null, React.createElement(GraphEditor, { onShowGraphView: () => {}, ...props }))
    )
  )
}

describe('GraphEditor, dialogue désigné par l’adresse (scène)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
    toastMock.mockReset()
    useGraphStore.getState().resetGraph()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['route dialogue', 'Réussite 50%'])('charge la scène de l’adresse, telle quelle : %s', async (sceneId) => {
    vi.mocked(getDocument).mockResolvedValueOnce({
      document: { nodes: [{ id: 'START', speaker: 'PNJ', line: 'Bonjour', choices: [] }] },
      schemaVersion: '1.2.0',
      revision: 1,
    })
    vi.mocked(getLayout).mockResolvedValueOnce({ layout: {}, revision: 1 })
    vi.mocked(validateGraph).mockResolvedValueOnce({ valid: true, errors: [], warnings: [] })

    renderGraphEditor({ routeDialogueId: sceneId })

    await waitFor(() => expect(useGraphStore.getState().nodes.map((n) => n.id)).toContain('START'))
    expect(getDocument).toHaveBeenCalledExactlyOnceWith(sceneId)
    expect(useGraphStore.getState().dialogueMetadata.filename).toBe(sceneId)
    await waitFor(() => expect(validateGraph).toHaveBeenCalled())
  })

  it('exporte le JSON Unity courant via bannière Télécharger (Story 5.4)', async () => {
    const createObjectURLMock = vi.fn().mockReturnValue('blob:test-export')
    const revokeObjectURLMock = vi.fn()

    const originalCreateElement = document.createElement.bind(document)
    const anchor = originalCreateElement('a')
    const anchorClickSpy = vi.spyOn(anchor, 'click').mockImplementation(() => {})
    const createElementSpy = vi
      .spyOn(document, 'createElement')
      .mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
        if (tagName.toLowerCase() === 'a') {
          return anchor
        }
        return originalCreateElement(tagName, options)
      }) as typeof document.createElement)

    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectURLMock,
      revokeObjectURL: revokeObjectURLMock,
    })

    vi.mocked(previewUnityDialogueExport).mockResolvedValue(
      renderedExport({ filename: 'quest_arc.json' }),
    )

    useGraphStore.setState(
      {
        ...useGraphStore.getState(),
        nodes: [
          {
            id: 'START',
            type: 'dialogueNode',
            position: { x: 0, y: 0 },
            data: {
              stableId: 'node-a1b2c3d4e5f6789012345678abcdef01',
              displayName: 'Ouverture',
              line: 'Bonjour',
              speaker: 'PNJ',
              choices: [{ choiceId: 'choice_reply', text: 'Répondre' }],
            },
          },
          {
            id: 'END',
            type: 'endNode',
            position: { x: 0, y: 200 },
            data: { line: '' },
          },
        ],
        documentId: 'quest_arc',
        hasUnsavedChanges: false,
        dialogueMetadata: {
          title: 'Quest Arc',
          filename: 'quest_arc',
          node_count: 1,
          edge_count: 0,
        },
      },
      true
    )

    const viewBar = document.body.appendChild(document.createElement('div'))
    const notices = document.body.appendChild(document.createElement('div'))
    renderGraphEditor({ sceneViewBarSlot: viewBar, sceneNoticeSlot: notices })

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /actions/i }))
    await user.click(screen.getByRole('menuitem', { name: /export unity/i }))

    // Conforme : le fichier part au clic sur « Export Unity » ; le bandeau le redonne.
    expect(notices).toContainElement(await screen.findByTestId('export-download-banner'))
    expect(screen.getByTestId('export-download-filename')).toHaveTextContent('quest_arc.json')
    expect(createObjectURLMock).toHaveBeenCalledOnce()
    expect(anchor.download).toBe('quest_arc.json')
    expect(anchorClickSpy).toHaveBeenCalledOnce()
    expect(screen.queryByTestId('schema-validation-panel')).toBeNull()

    await user.click(screen.getByTestId('export-download-button'))
    expect(anchorClickSpy).toHaveBeenCalledTimes(2)

    createElementSpy.mockRestore()
    vi.unstubAllGlobals()
    viewBar.remove()
    notices.remove()
  })

  it('bannière Télécharger : fermée en passant à une autre scène', async () => {
    vi.mocked(getDocument).mockResolvedValue({
      document: { nodes: [{ id: 'START', speaker: 'PNJ', line: 'Bonjour', choices: [] }] },
      schemaVersion: '1.2.0',
      revision: 1,
    })
    vi.mocked(getLayout).mockResolvedValue({ layout: {}, revision: 1 })
    vi.mocked(validateGraph).mockResolvedValue({ valid: true, errors: [], warnings: [] })
    vi.mocked(previewUnityDialogueExport).mockResolvedValue(renderedExport({ filename: 'forgeron.json' }))
    const viewBar = document.body.appendChild(document.createElement('div'))
    const notices = document.body.appendChild(document.createElement('div'))
    const queryClient = makeQueryClient()
    const editor = (sceneId: string) => (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <GraphEditor onShowGraphView={() => {}} sceneViewBarSlot={viewBar} sceneNoticeSlot={notices} routeDialogueId={sceneId} />
        </MemoryRouter>
      </QueryClientProvider>
    )
    try {
      const { rerender } = render(editor('forgeron'))
      await waitFor(() => expect(useGraphStore.getState().dialogueMetadata.filename).toBe('forgeron'))
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: /actions/i }))
      await user.click(screen.getByRole('menuitem', { name: /export unity/i }))
      expect(await screen.findByTestId('export-download-banner')).toBeInTheDocument()

      rerender(editor('taverne'))
      await waitFor(() => expect(screen.queryByTestId('export-download-banner')).toBeNull())
    } finally {
      viewBar.remove()
      notices.remove()
    }
  })
})

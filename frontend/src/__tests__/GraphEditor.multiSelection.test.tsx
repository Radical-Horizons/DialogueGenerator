import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import type { GraphState } from '../store/graphStore'
import { useGraphStore } from '../store/graphStore'
import { openScene } from '../testFixtures/openScene'
import { GraphEditor } from '../components/graph/GraphEditor'
import { toastManager, UNDO_TOAST_MS } from '../store/toastStore'

const toastMock = vi.fn()

function makeQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

vi.mock('../components/graph/GraphCanvas', () => ({
  GraphCanvas: () => React.createElement('div', { 'data-testid': 'graph-canvas' }),
}))

vi.mock('../components/graph/JumpToNodeModal', () => ({
  JumpToNodeModal: () => null,
}))

vi.mock('../components/graph/GraphFiltersPanel', () => ({
  GraphFiltersPanel: () => null,
}))

vi.mock('../components/usage/DialogueCostBreakdown', () => ({
  DialogueCostBreakdown: () => null,
}))

vi.mock('../utils/graphExport', () => ({
  exportGraphToPNG: vi.fn(),
  exportGraphToSVG: vi.fn(),
}))

vi.mock('../hooks/useKeyboardShortcuts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../hooks/useKeyboardShortcuts')>()),
  useKeyboardShortcuts: () => undefined,
}))

vi.mock('../components/shared', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    useToast: () => toastMock,
    ConfirmDialog: ({
      isOpen,
      title,
      message,
      confirmLabel = 'Confirmer',
      cancelLabel = 'Annuler',
      onConfirm,
      onCancel,
    }: {
      isOpen: boolean
      title: string
      message: string
      confirmLabel?: string
      cancelLabel?: string
      onConfirm: () => void
      onCancel: () => void
    }) =>
      isOpen
        ? React.createElement(
            'div',
            { role: 'dialog', 'aria-label': title },
            React.createElement('div', null, message),
            React.createElement('button', { onClick: onCancel }, cancelLabel),
            React.createElement('button', { onClick: onConfirm }, confirmLabel)
          )
        : null,
  }
})

function renderGraphEditor() {
  const queryClient = makeQueryClient()
  return render(
    React.createElement(
      QueryClientProvider,
      { client: queryClient },
      React.createElement(MemoryRouter, null, React.createElement(GraphEditor, { onShowGraphView: () => {} }))
    )
  )
}

describe('GraphEditor multi-selection toolbar (Story 2.10)', () => {
  beforeEach(() => {
    toastMock.mockReset()
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
    useGraphStore.getState().resetGraph()
    openScene({
      nodes: [
        {
          id: 'n1',
          type: 'dialogueNode',
          position: { x: 0, y: 0 },
          data: { id: 'n1', line: 'Hello' },
        },
        {
          id: 'n2',
          type: 'dialogueNode',
          position: { x: 100, y: 0 },
          data: { id: 'n2', line: 'World' },
        },
      ],
      edges: [],
      selectedNodeId: 'n1',
      selectedNodeIds: ['n1', 'n2'],
      isLoading: false,
      isSaving: false,
      isGenerating: false,
      hasUnsavedChanges: false,
      validationErrors: [],
    } satisfies Partial<GraphState>)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows the multi-selection badge and batch operation buttons', () => {
    renderGraphEditor()

    expect(screen.getByText('2 répliques sélectionnées')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ajouter une étiquette' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Valider la sélection' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Supprimer la sélection' })).toBeInTheDocument()
  })

  it('tags all selected nodes and shows the confirmation toast', async () => {
    renderGraphEditor()

    await act(async () => {
      screen.getByRole('button', { name: 'Ajouter une étiquette' }).click()
    })
    await act(async () => {
      screen.getByRole('option', { name: 'À réviser' }).click()
    })

    expect((useGraphStore.getState().nodes.find((node) => node.id === 'n1')?.data as Record<string, unknown>).tag).toBe('À réviser')
    expect((useGraphStore.getState().nodes.find((node) => node.id === 'n2')?.data as Record<string, unknown>).tag).toBe('À réviser')
    expect(toastMock).toHaveBeenCalledWith('Étiquette « À réviser » ajoutée à 2 répliques', 'success', 3000)
  })

  it('validates the selected nodes and reports selected issues in the toast', async () => {
    const validateGraphMock: GraphState['validateGraph'] = vi.fn().mockImplementation(async () => {
      useGraphStore.setState({
        validationErrors: [
          {
            node_id: 'n1',
            severity: 'warning',
            message: 'Warn',
            type: 'missing_dialogue_text',
          },
        ] as GraphState['validationErrors'],
      })
    })

    useGraphStore.setState({ validateGraph: validateGraphMock } satisfies Partial<GraphState>)

    renderGraphEditor()

    await act(async () => {
      screen.getByRole('button', { name: 'Valider la sélection' }).click()
    })

    await waitFor(() => {
      expect(validateGraphMock).toHaveBeenCalled()
      expect(toastMock).toHaveBeenCalledWith(
        'Validation de 2 répliques : 1 signalement',
        'warning',
        3000
      )
    })
  })

  it('supprime la sélection sans question : aucune modale, toast « 2 répliques supprimées · Annuler » (20.18 lot C)', async () => {
    toastManager.clear()
    renderGraphEditor()

    await act(async () => {
      screen.getByRole('button', { name: 'Supprimer la sélection' }).click()
    })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(useGraphStore.getState().nodes).toHaveLength(0)
    expect(useGraphStore.getState().selectedNodeIds).toEqual([])
    expect(useGraphStore.getState().selectedNodeId).toBeNull()
    const undoToast = toastManager.getToasts().at(-1)
    expect(undoToast).toMatchObject({ message: '2 répliques supprimées', duration: UNDO_TOAST_MS, countdown: true })
    expect(undoToast?.actions?.[0]).toMatchObject({ label: 'Annuler', hint: 'CTRL+Z' })
  })
})

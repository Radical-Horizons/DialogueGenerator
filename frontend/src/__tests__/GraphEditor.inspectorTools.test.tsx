/**
 * Sur bureau, les outils du menu Qualités vivent dans l'inspecteur : le canvas n'est jamais
 * masqué et aucune fenêtre flottante ne se superpose à lui. Depuis la story 20.15, l'inspecteur
 * n'existe qu'avec le réglage « Ancien éditeur » ; « Règles de contexte » d'Actions ▾ ouvre sa
 * fenêtre dans tous les cas.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import React from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GraphEditor } from '../components/graph/GraphEditor'
import { useGraphStore } from '../store/graphStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'

const toolbarOverrides = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))

vi.mock('../components/graph/GraphCanvas', () => ({
  GraphCanvas: () => React.createElement('div', { 'data-testid': 'graph-canvas-stub' }),
}))

vi.mock('../components/graph/GraphEditorHeader', () => ({
  GraphEditorHeader: () => null,
}))


vi.mock('../components/graph/DeleteNodeConfirmModal', () => ({
  DeleteNodeConfirmModal: () => null,
}))

vi.mock('../components/shared', () => ({
  useToast: () => vi.fn(),
  SaveStatusIndicator: () => null,
  ConfirmDialog: () => null,
  Badge: ({ children }: { children: React.ReactNode }) => React.createElement('span', null, children),
}))

vi.mock('../utils/graphExport', () => ({
  exportGraphToPNG: vi.fn(),
  exportGraphToSVG: vi.fn(),
}))

vi.mock('../hooks/useKeyboardShortcuts', () => ({
  useKeyboardShortcuts: () => undefined,
}))

vi.mock('../hooks/useNarrowInlineSize', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../hooks/useNarrowInlineSize')>()
  return { ...mod, useNarrowInlineSize: () => ({ ref: () => undefined, isNarrow: false }) }
})

vi.mock('../components/context/ContextRulesEditor', () => ({
  ContextRulesEditor: () => React.createElement('div', { 'data-testid': 'context-rules-editor' }),
}))

vi.mock('../components/unityDialogues/UnityDialogueList', () => ({
  UnityDialogueList: React.forwardRef(function UnityDialogueListMock(_props, ref) {
    React.useImperativeHandle(ref, () => ({ refresh: () => undefined }))
    return React.createElement('div', { 'data-testid': 'unity-dialogue-list' })
  }),
}))

vi.mock('../hooks/useGraphToolbar', async () => {
  const { makeMockGraphToolbar } = await import('../testFixtures/graphToolbar')
  return { useGraphToolbar: () => makeMockGraphToolbar(toolbarOverrides.current) }
})

vi.mock('../hooks/useDialogueLoader', () => ({
  useDialogueLoader: () => ({
    selectedDialogue: null,
    setSelectedDialogue: vi.fn(),
    isLoadingDialogue: false,
    activeDialogueFilename: 'test-dialogue.json',
    activeDialogueTitle: 'Test',
    hasActiveDialogue: true,
    handleSave: async () => {},
    dialogueListRef: { current: { refresh: vi.fn() } },
  }),
}))

vi.mock('../api/graph', () => ({
  getNodePrompt: vi.fn(),
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
  detectAiSlop: vi.fn(),
}))

function renderEditor() {
  return render(
    React.createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      React.createElement(GraphEditor)
    )
  )
}

describe('GraphEditor — outils dans l’inspecteur', () => {
  beforeEach(() => {
    toolbarOverrides.current = {}
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ inspectorTab: 'node', legacyInspector: true })
  })
  afterEach(() => {
    useUiLayoutStore.setState({ legacyInspector: false })
  })

  it('l’onglet SLOP affiche l’anti-slop dans l’inspecteur, canvas toujours présent', () => {
    useUiLayoutStore.setState({ inspectorTab: 'slop' })
    renderEditor()

    const inspector = screen.getByTestId('graph-inspector')
    expect(within(inspector).getByTestId('graph-inspector-tab-slop')).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(within(inspector).getByTestId('graph-ai-slop-panel')).toBeInTheDocument()
    expect(within(inspector).getByTestId('graph-ai-slop-detect')).toBeInTheDocument()
    expect(screen.getByTestId('graph-canvas-stub')).toBeVisible()
  })

  it('l’anti-slop du toolbar n’ouvre plus de fenêtre flottante sur bureau', () => {
    toolbarOverrides.current = { showAiSlopPanel: true, showQualityLlmPanel: true }
    renderEditor()

    expect(screen.queryByTestId('graph-ai-slop-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('graph-quality-llm-panel')).not.toBeInTheDocument()
  })

  it('la validation schéma s’ouvre dans SANTÉ, avec son verdict', () => {
    toolbarOverrides.current = {
      showSchemaValidationPanel: true,
      schemaValidationIsValid: false,
      schemaValidationErrors: ['choices trop long'],
      schemaValidationErrorCount: 1,
    }
    renderEditor()

    expect(useUiLayoutStore.getState().inspectorTab).toBe('health')
    const inspector = screen.getByTestId('graph-inspector')
    expect(within(inspector).getByTestId('schema-validation-panel')).toBeInTheDocument()
    expect(within(inspector).getByTestId('schema-status-badge')).toHaveTextContent('1 erreur')
  })

  it('sans validation demandée, SANTÉ n’affiche pas de bloc schéma', () => {
    useUiLayoutStore.setState({ inspectorTab: 'health' })
    renderEditor()

    expect(screen.queryByTestId('schema-validation-panel')).not.toBeInTheDocument()
  })
})

describe('GraphEditor — réglage « Ancien éditeur » masqué (20.15)', () => {
  beforeEach(() => {
    toolbarOverrides.current = {}
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ inspectorTab: 'node', legacyInspector: false })
  })

  it('aucun inspecteur, même hors scène ; les outils s’ouvrent en panneaux flottants', () => {
    toolbarOverrides.current = { showAiSlopPanel: true }
    renderEditor()

    expect(screen.queryByTestId('graph-inspector')).not.toBeInTheDocument()
    expect(screen.getByTestId('graph-ai-slop-panel')).toBeInTheDocument()
  })

  it('« Règles de contexte » : la fenêtre partagée avec le tiroir Contexte, fermée par ÉCHAP ×', () => {
    const setShowContextRulesModal = vi.fn()
    toolbarOverrides.current = { showContextRulesModal: true, setShowContextRulesModal }
    renderEditor()

    const modal = screen.getByTestId('context-rules-modal')
    expect(modal).toHaveAttribute('role', 'dialog')
    expect(within(modal).getByText('RÈGLES DE CONTEXTE')).toBeInTheDocument()
    expect(within(modal).getByTestId('context-rules-editor')).toBeInTheDocument()
    // Dans `body`, hors du volet du graphe (masqué hors de la vue Graphe d'une scène).
    expect(screen.getByTestId('graph-editor')).not.toContainElement(modal)
    within(modal).getByRole('button', { name: 'Fermer' }).click()
    expect(setShowContextRulesModal).toHaveBeenCalledWith(false)
  })
})

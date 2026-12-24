/**
 * Tests Story 17.7 — onglet Éditeur de Graphe : suppression de la colonne liste
 * en mode narrow et présence du combobox dans le header de toolbar.
 *
 * On mocke `useNarrowInlineSize` (Cf. dette technique 17.8) pour rendre le
 * test déterministe et rapide ; le calcul réel est couvert ailleurs.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import {
  PANEL_COMFORT_MIN_WIDTH_PX,
  GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX,
} from '../../theme/responsiveChrome'

let mockGraphEditorNarrow = false
let mockHasActiveDialogue = false

vi.mock('../../hooks/useNarrowInlineSize', () => ({
  useNarrowInlineSize: vi.fn((threshold: number) => {
    const ref: { current: HTMLDivElement | null } = { current: null }
    if (threshold === PANEL_COMFORT_MIN_WIDTH_PX) {
      return { ref, isNarrow: mockGraphEditorNarrow }
    }
    if (threshold === GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX) {
      return { ref, isNarrow: false }
    }
    return { ref, isNarrow: false }
  }),
}))

vi.mock('../../api/unityDialogues', () => ({
  listUnityDialogues: vi.fn().mockResolvedValue({ dialogues: [], total: 0 }),
  getUnityDialogue: vi.fn(),
  deleteUnityDialogue: vi.fn(),
  previewUnityDialogue: vi.fn(),
}))

// Sans ce mock, l'appel réseau réel échoue après le démontage de jsdom et
// UnityDialogueList fait un setState sur un environnement détruit (erreur non gérée en CI).
vi.mock('../../api/collections', () => ({
  listCollections: vi.fn().mockResolvedValue([]),
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  deleteCollection: vi.fn(),
  addDialoguesToCollection: vi.fn(),
  removeDialoguesFromCollection: vi.fn(),
  buildDocumentCollectionMap: () => new Map(),
}))

vi.mock('./GraphCanvas', () => ({
  GraphCanvas: () => <div data-testid="graph-canvas-mock" />,
}))

vi.mock('./GraphFiltersPanel', () => ({
  GraphFiltersPanel: () => null,
}))

vi.mock('./GraphSearchBar', () => ({
  GraphSearchBar: () => null,
}))

vi.mock('./BatchValidationReportModal', () => ({
  BatchValidationReportModal: () => null,
}))

vi.mock('./DialogueCostModal', () => ({
  DialogueCostModal: () => null,
}))

vi.mock('./GraphExportFormatDialog', () => ({
  GraphExportFormatDialog: () => null,
}))

vi.mock('./JumpToNodeModal', () => ({
  JumpToNodeModal: () => null,
}))

vi.mock('./GraphValidationPanel', () => ({
  GraphValidationPanel: () => null,
}))

const graphStoreState = {
  nodes: [] as Array<{ id: string; type: string; position: { x: number; y: number }; data: Record<string, unknown> }>,
  edges: [],
  selectedNodeId: null as string | null,
  selectedNodeIds: [],
  validationErrors: [],
  intentionalCycles: [],
  isLoading: false,
  isSaving: false,
  hasUnsavedChanges: false,
  lastSaveError: null,
  lastSavedAt: null,
  syncStatus: 'idle',
  lastAckSeq: 0,
  dialogueMetadata: { filename: '', title: '' },
  undoStack: [],
  redoStack: [],
  createEmptyNode: vi.fn(),
  addNode: vi.fn(),
  setSelectedNode: vi.fn(),
  setHighlightedNodes: vi.fn(),
  exportToUnity: vi.fn(() => '[]'),
  setTextCardsMode: vi.fn(),
}

vi.mock('../../store/graphStore', () => ({
  useGraphStore: Object.assign(
    vi.fn((selector?: (s: typeof graphStoreState) => unknown) =>
      selector ? selector(graphStoreState) : graphStoreState,
    ),
    {
      getState: vi.fn(() => graphStoreState),
      setState: vi.fn(),
      subscribe: vi.fn(() => vi.fn()),
    },
  ),
}))

/** Demande d'édition directe posée par la création manuelle d'un nœud. */
const mockGraphView = {
  nodeEditRequest: null as string | null,
  clearNodeEditRequest: vi.fn(),
  closePromptViewer: vi.fn(),
  scenarioPlaythrough: { active: false, showGraphPeek: false },
}
vi.mock('../../store/graphViewStore', () => ({
  useGraphViewStore: Object.assign(
    vi.fn((selector?: (s: typeof mockGraphView) => unknown) =>
      selector
        ? selector(mockGraphView)
        : { showFiltersPanel: false, setShowFiltersPanel: vi.fn() },
    ),
    { getState: () => mockGraphView },
  ),
}))

// Story 18.5b : la réplique du panneau est en lecture seule, plus de curseur à y poser.
vi.mock('./NodeEditorPanel', () => ({
  NodeEditorPanel: () => <div data-testid="node-editor-panel-mock" />,
}))

vi.mock('./GraphInspectorNodeSummary', () => ({
  GraphInspectorNodeSummary: () => <div data-testid="node-summary-mock" />,
}))

vi.mock('../../hooks/useDialogueLoader', () => ({
  useDialogueLoader: vi.fn(() => ({
    selectedDialogue: null,
    setSelectedDialogue: vi.fn(),
    isLoadingDialogue: false,
    activeDialogueFilename: mockHasActiveDialogue ? 'scene.json' : null,
    activeDialogueTitle: undefined,
    hasActiveDialogue: mockHasActiveDialogue,
    handleSave: vi.fn().mockResolvedValue(undefined),
    dialogueListRef: { current: null },
  })),
}))

vi.mock('../../hooks/useGraphToolbar', () => ({
  useGraphToolbar: vi.fn(() => ({
    showAutoLayoutDropdown: false,
    setShowAutoLayoutDropdown: vi.fn(),
    showActionsDropdown: false,
    setShowActionsDropdown: vi.fn(),
    showExportFormatDialog: false,
    setShowExportFormatDialog: vi.fn(),
    showValidationPanel: false,
    setShowValidationPanel: vi.fn(),
    showCostBreakdown: false,
    setShowCostBreakdown: vi.fn(),
    showShortcutsTooltip: false,
    setShowShortcutsTooltip: vi.fn(),
    showSearchBar: false,
    setShowSearchBar: vi.fn(),
    showJumpToNodeModal: false,
    setShowJumpToNodeModal: vi.fn(),
    showFiltersPanel: false,
    setShowFiltersPanel: vi.fn(),
    layoutDirection: 'TB',
    layoutSpacingMode: 'comfortable',
    setLayoutSpacingMode: vi.fn(),
    autoLayoutDropdownRef: { current: null },
    actionsDropdownRef: { current: null },
    actionsDropdownBtnRef: { current: null },
    canvasWrapperRef: { current: null },
    reactFlowInstance: null,
    handleAutoLayout: vi.fn().mockResolvedValue(undefined),
    handleOpenExportDialog: vi.fn(),
    handleExportPNG: vi.fn().mockResolvedValue(undefined),
    handleExportSVG: vi.fn().mockResolvedValue(undefined),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndoNow: false,
    canRedoNow: false,
  })),
}))

vi.mock('../../hooks/useBatchOperations', () => ({
  useBatchOperations: vi.fn(() => ({
    handleBatchDeleteSelection: vi.fn(),
    handleBatchTagSelection: vi.fn(),
    handleBatchValidateSelection: vi.fn(),
    showValidationReportForSelection: false,
    setShowValidationReportForSelection: vi.fn(),
  })),
}))

vi.mock('../shared', async (importActual) => {
  const actual = await importActual<typeof import('../shared')>()
  return {
    ...actual,
    useToast: vi.fn(() => vi.fn()),
    ConfirmDialog: () => null,
  }
})

vi.mock('@tanstack/react-query', async (importActual) => {
  const actual = await importActual<typeof import('@tanstack/react-query')>()
  return {
    ...actual,
    useQueryClient: vi.fn(() => ({
      invalidateQueries: vi.fn(),
    })),
  }
})

vi.mock('reactflow', () => ({
  ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}))

import { GraphEditor } from './GraphEditor'
import { useUiLayoutStore } from '../../store/uiLayoutStore'

describe('GraphEditor — 17.7 sélecteur de dialogue dans toolbar narrow', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGraphEditorNarrow = false
  })

  it('narrow: colonne liste absente, combobox présent dans le header', async () => {
    mockGraphEditorNarrow = true
    render(<GraphEditor />)

    expect(await screen.findByTestId('graph-editor-header-selector')).toBeInTheDocument()
    expect(screen.getByTestId('dialogue-combobox-trigger')).toBeInTheDocument()
    expect(screen.queryByTestId('unity-dialogue-list')).not.toBeInTheDocument()
  })

  it('desktop: colonne liste présente, combobox absent (non-régression)', async () => {
    mockGraphEditorNarrow = false
    render(<GraphEditor />)

    expect(await screen.findByTestId('unity-dialogue-list')).toBeInTheDocument()
    expect(screen.queryByTestId('graph-editor-header-selector')).not.toBeInTheDocument()
    expect(screen.queryByTestId('dialogue-combobox-trigger')).not.toBeInTheDocument()
  })
})

describe('GraphEditor — panneau vide sans dialogue (design system)', () => {
  it('étiquette mono « Graphe » puis une phrase, sans emoji ni icône', async () => {
    render(<GraphEditor />)

    const empty = await screen.findByTestId('graph-empty-state')
    expect(empty).toHaveTextContent(/^Graphe/)
    // Story 20.18 lot C : la phrase dit quoi faire, et mène à l'Accueil des scènes.
    expect(empty).toHaveTextContent(
      "Choisissez une scène dans la liste à gauche, ou ouvrez-en une depuis l'Accueil : son graphe s'affichera ici",
    )
    expect(within(empty).getByRole('link', { name: "l'Accueil" })).toHaveAttribute('href', '/scene')
    expect(empty.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u)
    expect(empty.querySelector('svg, img')).toBeNull()
  })
})

// Inspecteur = réglage « Ancien éditeur » affiché (story 20.15), posé pour toute la suite.
describe('GraphEditor — inspecteur du nœud sélectionné (2e)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockHasActiveDialogue = true
    useUiLayoutStore.setState({ inspectorTab: 'node', legacyInspector: true })
    graphStoreState.nodes = [{ id: 'n1', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: '' } }]
    graphStoreState.selectedNodeId = 'n1'
  })

  afterEach(() => {
    useUiLayoutStore.setState({ legacyInspector: false })
    mockHasActiveDialogue = false
    mockGraphView.nodeEditRequest = null
    graphStoreState.nodes = []
    graphStoreState.selectedNodeId = null
  })

  it('un nœud existant s’ouvre en lecture', async () => {
    render(<GraphEditor />)

    expect(await screen.findByTestId('node-summary-mock')).toBeInTheDocument()
    expect(screen.queryByTestId('node-editor-panel-mock')).not.toBeInTheDocument()
  })

  it('un nœud créé à la main s’ouvre directement en édition (régression Story 1.6 AC#2)', async () => {
    mockGraphView.nodeEditRequest = 'n1'
    render(<GraphEditor />)

    expect(await screen.findByTestId('node-editor-panel-mock')).toBeInTheDocument()
    expect(screen.queryByTestId('node-summary-mock')).not.toBeInTheDocument()
    expect(mockGraphView.clearNodeEditRequest).toHaveBeenCalled()
  })

  it('« Éditer » sur le nœud déjà sélectionné ouvre l’édition (Story 18.9)', async () => {
    const { rerender } = render(<GraphEditor />)
    expect(await screen.findByTestId('node-summary-mock')).toBeInTheDocument()

    mockGraphView.nodeEditRequest = 'n1'
    rerender(<GraphEditor />)

    expect(await screen.findByTestId('node-editor-panel-mock')).toBeInTheDocument()
    expect(mockGraphView.clearNodeEditRequest).toHaveBeenCalled()
  })

  it('« Éditer » depuis un autre onglet ramène sur NŒUD en édition', async () => {
    useUiLayoutStore.setState({ inspectorTab: 'health' })
    const { rerender } = render(<GraphEditor />)
    expect(screen.queryByTestId('node-summary-mock')).not.toBeInTheDocument()

    mockGraphView.nodeEditRequest = 'n1'
    rerender(<GraphEditor />)

    expect(await screen.findByTestId('node-editor-panel-mock')).toBeInTheDocument()
    expect(useUiLayoutStore.getState().inspectorTab).toBe('node')
  })

  it("en scène (`ui.legacyInspector = '1'`), la demande d’une carte créée va à son champ : le panneau reste en lecture (story 18.9)", async () => {
    useUiLayoutStore.setState({ legacyInspector: true })
    mockGraphView.nodeEditRequest = 'n1'
    try {
      render(<GraphEditor mode="scene" />)

      expect(await screen.findByTestId('node-summary-mock')).toBeInTheDocument()
      expect(screen.queryByTestId('node-editor-panel-mock')).not.toBeInTheDocument()
      expect(mockGraphView.clearNodeEditRequest).not.toHaveBeenCalled()
    } finally {
      useUiLayoutStore.setState({ legacyInspector: false })
    }
  })

  it('en scène sans inspecteur (réglage masqué, défaut) : ni lecture ni formulaire, la demande reste au champ de la carte', () => {
    useUiLayoutStore.setState({ legacyInspector: false })
    mockGraphView.nodeEditRequest = 'n1'
    render(<GraphEditor mode="scene" />)

    expect(screen.queryByTestId('graph-inspector')).not.toBeInTheDocument()
    expect(screen.queryByTestId('node-summary-mock')).not.toBeInTheDocument()
    expect(screen.queryByTestId('node-editor-panel-mock')).not.toBeInTheDocument()
    expect(mockGraphView.clearNodeEditRequest).not.toHaveBeenCalled()
  })

  it('une demande pour un autre nœud laisse la lecture', async () => {
    mockGraphView.nodeEditRequest = 'autre'
    render(<GraphEditor />)

    expect(await screen.findByTestId('node-summary-mock')).toBeInTheDocument()
  })
})

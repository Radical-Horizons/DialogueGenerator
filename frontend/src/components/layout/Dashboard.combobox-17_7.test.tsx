import type { ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import { useContextStore } from '../../store/contextStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'

vi.mock('../../store/contextStore')
vi.mock('../../store/contextConfigStore', () => ({
  useContextConfigStore: vi.fn(() => ({
    loadDefaultConfig: vi.fn().mockResolvedValue(undefined),
  })),
}))
vi.mock('../../store/graphStore', () => {
  const state = {
    selectedNodeId: null,
    nodes: [],
    isGenerating: false,
    dialogueMetadata: { title: 'Nouveau Dialogue', node_count: 0, edge_count: 0 },
    documentId: null,
  }
  return {
    useGraphStore: Object.assign(
      vi.fn((selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state)),
      { subscribe: vi.fn(() => vi.fn()) },
    ),
  }
})
vi.mock('../graph/GraphEditor', () => ({
  GraphEditor: () => <div data-testid="graph-editor">Graph Editor</div>,
}))
vi.mock('../context/ContextSelector', () => ({
  ContextSelector: () => <div data-testid="context-selector">Context Selector</div>,
}))
vi.mock('../../api/unityDialogues', () => ({
  listUnityDialogues: vi.fn().mockResolvedValue({ dialogues: [], total: 0 }),
  getUnityDialogue: vi.fn(),
  deleteUnityDialogue: vi.fn(),
  previewUnityDialogue: vi.fn(),
}))

const mockUseContextStore = vi.mocked(useContextStore)

function Wrapper({ children }: { children: ReactNode }) {
  return <BrowserRouter>{children}</BrowserRouter>
}

/**
 * Écran 1c : la navigation de sections vit dans `Header`, pas dans `Dashboard`.
 * Cette suite rend `Dashboard` seul : elle change donc de section par le store
 * partagé. Le clic sur les libellés est couvert par `Header.section-nav.test.tsx`.
 */
async function goToSection(tab: 'edition' | 'graph') {
  await act(async () => {
    useUiLayoutStore.getState().setCenterPanelTab(tab)
  })
}

describe('Dashboard — 17.7 sélecteur de dialogue dans toolbar', () => {
  let Dashboard: typeof import('./Dashboard').Dashboard

  beforeEach(async () => {
    // Section Graphe au montage : la colonne Éditer se monte au changement de section,
    // dans le conteneur déjà dimensionné (mesure de `useNarrowInlineSize`).
    useUiLayoutStore.getState().setCenterPanelTab('graph')
    vi.clearAllMocks()
    Dashboard = (await import('./Dashboard')).Dashboard


    mockUseContextStore.mockReturnValue({
      selections: {
        characters: [],
        locations: [],
        items: [],
        species: [],
        communities: [],
        dialogues_examples: [],
      },
      toggleCharacter: vi.fn(),
      toggleLocation: vi.fn(),
      toggleItem: vi.fn(),
      toggleSpecies: vi.fn(),
      toggleCommunity: vi.fn(),
      clearSelections: vi.fn(),
    } as ReturnType<typeof useContextStore>)
  })

  it('narrow: onglet Édition de Dialogues — colonne liste absente, combobox présent', async () => {

    render(
      <Wrapper>
        <div style={{ width: 480, height: 900, overflow: 'hidden' }}>
          <Dashboard />
        </div>
      </Wrapper>
    )

    await goToSection('edition')

    await waitFor(() => {
      expect(screen.getByTestId('dialogue-combobox-trigger')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('unity-dialogue-list')).not.toBeInTheDocument()
  })

  it('desktop: onglet Édition de Dialogues — colonne liste présente, combobox absent', async () => {

    render(
      <Wrapper>
        <div style={{ width: 1440, height: 900, overflow: 'hidden' }}>
          <Dashboard />
        </div>
      </Wrapper>
    )

    await goToSection('edition')

    await waitFor(() => {
      expect(screen.getByTestId('unity-dialogue-list')).toBeInTheDocument()
    })
    expect(screen.queryByTestId('dialogue-combobox-trigger')).not.toBeInTheDocument()
  })
})

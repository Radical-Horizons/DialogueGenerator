import type { ReactNode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useShellKeyboardFocusScroller } from '../../hooks/useShellKeyboardFocusScroller'
import { BrowserRouter } from 'react-router-dom'
import { useContextStore } from '../../store/contextStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { useWriteSlotStore } from '../../store/writeSlotStore'
import { panelHeaderMonoLabel } from '../../theme/responsiveChrome'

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
  GraphEditor: ({ routeDialogueId }: { routeDialogueId?: string }) => (
    <div data-testid="graph-editor" data-route-dialogue={routeDialogueId ?? ''}>
      Graph Editor
    </div>
  ),
}))

vi.mock('../unityDialogues/UnityDialogueDetails', () => ({
  UnityDialogueDetails: ({
    filename,
    onGenerateContinuation,
  }: {
    filename: string
    onGenerateContinuation?: (target: { filename: string; nodeId: string }) => void
  }) => (
    <div data-testid="unity-dialogue-details">
      {filename}
      <button type="button" onClick={() => onGenerateContinuation?.({ filename, nodeId: 'NODE_2' })}>
        Générer la suite
      </button>
    </div>
  ),
}))

vi.mock('../context/ContextSelector', () => ({
  ContextSelector: () => (
    <div data-testid="context-selector">
      Context Selector
      <input type="search" placeholder="Rechercher..." aria-label="Rechercher" />
    </div>
  ),
}))

vi.mock('../../api/unityDialogues', () => ({
  listUnityDialogues: vi.fn().mockResolvedValue({ dialogues: [], total: 0 }),
  getUnityDialogue: vi.fn(),
  deleteUnityDialogue: vi.fn(),
  previewUnityDialogue: vi.fn(),
}))

const mockUseContextStore = vi.mocked(useContextStore)

function getOpenLeftPanelButton() {
  return (
    screen.queryByRole('button', { name: /ouvrir (le panneau )?gdd/i }) ??
    screen.getByRole('button', { name: /déplier le panneau gauche/i })
  )
}

function getOpenRightPanelButton() {
  return (
    screen.queryByRole('button', { name: /ouvrir (le panneau )?détails/i }) ??
    screen.getByRole('button', { name: /déplier le panneau droit/i })
  )
}

/** Même listener que `MainLayout` (tests sans layout parent). */
function TestShellKeyboardFocus({ children }: { children: ReactNode }) {
  useShellKeyboardFocusScroller(true)
  return <>{children}</>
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

describe('Dashboard', () => {
  let Dashboard: typeof import('./Dashboard').Dashboard

  afterEach(() => {
    Reflect.deleteProperty(window, 'visualViewport')
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 768 })
    window.dispatchEvent(new Event('resize'))
  })

  beforeEach(async () => {
    // La section active est un état de store partagé : chaque test repart d'Éditer.
    useUiLayoutStore.getState().setCenterPanelTab('edition')
    window.history.replaceState(null, '', '/?section=edition')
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

  it('affiche les trois panneaux : contexte, section Éditer, détail de la fiche', async () => {
    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    // Colonne liste ou sélecteur compact selon la largeur mesurée (17.7) : la section Éditer est là.
    await waitFor(() =>
      expect(
        screen.queryByTestId('unity-dialogue-list') ?? screen.queryByTestId('dialogue-combobox-trigger'),
      ).not.toBeNull(),
    )
    expect(screen.getByTestId('right-panel-header-label')).toHaveTextContent('Détails')
    expect(screen.getByTestId('details-empty')).toBeInTheDocument()
  })

  // Story 20.11 lot D : la page Générer est partie, son panneau droit avec elle.
  it('le panneau droit ne garde que le détail : ni Prompt, ni Dialogue généré, ni Trace', () => {
    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    expect(screen.queryByTestId('right-panel-tablist')).toBeNull()
    expect(screen.queryByTestId('right-panel-tab-prompt')).toBeNull()
    expect(screen.queryByTestId('right-panel-tab-dialogue')).toBeNull()
    expect(screen.queryByTestId('right-panel-tab-trace')).toBeNull()
    expect(screen.queryByTestId('generation-panel')).toBeNull()
    // L'édition de nœud vit dans l'inspecteur du graphe (écran 2e), jamais ici.
    expect(screen.queryByRole('button', { name: /édition de nœud/i })).toBeNull()
  })

  it('« Générer la suite » de l’onglet Éditer ouvre la scène en vue Graphe, emplacement demandé', async () => {
    const requestPendingSlot = vi.fn()
    useWriteSlotStore.setState({ requestPendingSlot } as never)
    window.history.replaceState(null, '', '/?section=edition&dialogue=Rencontre.json')
    const user = userEvent.setup()
    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await user.click(await screen.findByRole('button', { name: 'Générer la suite' }))

    expect(requestPendingSlot).toHaveBeenCalledWith({ filename: 'Rencontre.json', nodeId: 'NODE_2' })
    await waitFor(() => expect(window.location.pathname).toBe('/scene'))
    const params = new URLSearchParams(window.location.search)
    expect(params.get('scene')).toBe('Rencontre')
    expect(params.get('vue')).toBe('graphe')
  })

  describe('adresse : F5 revient sur la section et le dialogue', () => {
    function renderDashboard() {
      render(
        <BrowserRouter>
          <Dashboard />
        </BrowserRouter>
      )
    }

    // Sans section, `/` mène à la scène (`DashboardRoute`) : l'adresse la porte toujours.
    it('recopie toujours la section dans l’adresse', async () => {
      renderDashboard()
      await waitFor(() => expect(window.location.search).toBe('?section=edition'))

      await goToSection('graph')
      await waitFor(() => expect(window.location.search).toBe('?section=graph'))

      await goToSection('edition')
      await waitFor(() => expect(window.location.search).toBe('?section=edition'))
    })

    it('rouvre en Éditer le dialogue porté par l’adresse', async () => {
      window.history.replaceState(null, '', '/?section=edition&dialogue=Rencontre+%C3%A0+Nef.json')
      useUiLayoutStore.getState().setCenterPanelTab('edition')

      renderDashboard()

      expect(await screen.findByTestId('unity-dialogue-details')).toHaveTextContent(
        'Rencontre à Nef.json'
      )
      expect(window.location.search).toBe('?section=edition&dialogue=Rencontre+%C3%A0+Nef.json')
    })

    it('demande au graphe de rouvrir le dialogue, sans le perdre de l’adresse avant la fin du chargement', async () => {
      window.history.replaceState(null, '', '/?section=graph&dialogue=Rencontre+%C3%A0+Nef.json')
      useUiLayoutStore.getState().setCenterPanelTab('graph')

      renderDashboard()

      expect(await screen.findByTestId('graph-editor')).toHaveAttribute(
        'data-route-dialogue',
        encodeURIComponent('Rencontre à Nef.json')
      )
      expect(window.location.search).toBe('?section=graph&dialogue=Rencontre+%C3%A0+Nef.json')
    })

  })

  describe('section Graphe (2e) : repli automatique', () => {
    function renderDashboard() {
      render(
        <BrowserRouter>
          <Dashboard />
        </BrowserRouter>
      )
    }

    async function settle() {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20))
      })
    }

    it('replie les panneaux à l’entrée', async () => {
      renderDashboard()
      expect(screen.getByTestId('context-selector')).toBeInTheDocument()

      await goToSection('graph')

      await waitFor(() => expect(screen.queryByTestId('context-selector')).toBeNull())
      expect(screen.queryByTestId('right-panel-header-label')).toBeNull()
    })

    it('la languette GDD déplie le panneau et le laisse ouvert', async () => {
      const user = userEvent.setup()
      renderDashboard()
      await goToSection('graph')
      await waitFor(() => expect(screen.queryByTestId('context-selector')).toBeNull())

      await user.click(getOpenLeftPanelButton())
      await settle()

      expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    })

    it('la languette Détails déplie le panneau et le laisse ouvert', async () => {
      const user = userEvent.setup()
      renderDashboard()
      await goToSection('graph')
      await waitFor(() => expect(screen.queryByTestId('right-panel-header-label')).toBeNull())

      await user.click(getOpenRightPanelButton())
      await settle()

      expect(screen.getByTestId('right-panel-header-label')).toBeInTheDocument()
    })

    it('restaure les panneaux à la sortie de la section', async () => {
      renderDashboard()
      await goToSection('graph')
      await waitFor(() => expect(screen.queryByTestId('context-selector')).toBeNull())

      await goToSection('edition')

      expect(await screen.findByTestId('context-selector')).toBeInTheDocument()
    })
  })

  it('affiche le panneau de sélection de contexte à gauche', () => {
    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    // Le ContextSelector devrait être présent
    expect(screen.getByTestId('context-selector')).toBeInTheDocument()
  })

  it('affiche le message par défaut dans le panneau Détails', async () => {
    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByText(/sélectionnez un élément de contexte pour voir ses détails/i)).toBeInTheDocument()
    })
  })

  it('active un mode narrow à 320px: panneaux latéraux repliés mais ré-ouvrables', async () => {
    const user = userEvent.setup()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 320 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    // En mode narrow, le contenu du panneau gauche ne doit pas forcer un 3-panneaux compressé
    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    // Et des contrôles explicites permettent de ré-ouvrir les panneaux
    const expandLeft = getOpenLeftPanelButton()
    const expandRight = getOpenRightPanelButton()
    expect(expandLeft).toBeInTheDocument()
    expect(expandRight).toBeInTheDocument()

    await user.click(expandLeft)
    expect(screen.getByTestId('context-selector')).toBeInTheDocument()
  })

  it('active un mode tablette à 768px: drawers GDD + détails (FR120)', async () => {
    const user = userEvent.setup()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 768 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    expect(getOpenLeftPanelButton()).toBeInTheDocument()
    expect(getOpenRightPanelButton()).toBeInTheDocument()

    await user.click(getOpenLeftPanelButton())
    await waitFor(() => {
      const dlg = screen.getByRole('dialog', { name: /contexte gdd/i })
      expect(dlg).toHaveAttribute('aria-modal', 'true')
      expect(screen.getByTestId('narrow-drawer-backdrop')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /fermer le panneau contexte gdd/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /fermer le panneau contexte gdd/i }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /contexte gdd/i })).not.toBeInTheDocument()
    })

    await user.click(getOpenRightPanelButton())
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /^détails$/i })).toHaveAttribute('aria-modal', 'true')
      expect(screen.getByTestId('details-empty')).toBeInTheDocument()
    })
  })

  it('mobile 375px: même comportement narrow que 320px (panneaux latéraux repliés)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })
    expect(getOpenLeftPanelButton()).toBeInTheDocument()
  })

  it('desktop 1024px: panneaux latéraux visibles par défaut (non-régression layout 3 colonnes)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    })
    expect(
      screen.queryByRole('button', { name: /ouvrir (le panneau )?gdd/i }) ??
        screen.queryByRole('button', { name: /déplier le panneau gauche/i })
    ).not.toBeInTheDocument()
  })

  it('FR118 17.6: titre panneau GDD plus compact quand la colonne centrale est étroite (desktop)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 })
    window.dispatchEvent(new Event('resize'))

    const { unmount } = render(
      <BrowserRouter>
        <div style={{ width: 1400, height: 700 }}>
          <Dashboard />
        </div>
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    })

    // Écran 1c : la colonne GDD n'a plus de barre de titre (le libellé
    // « CONTEXTE — N FICHES » de ContextSelector en tient lieu). Le panneau droit
    // est le dernier en-tête latéral : c'est lui qui porte la densité adaptive.
    const titleComfortable = screen.getByTestId('right-panel-header-label')
    expect(titleComfortable).toHaveStyle({
      fontSize: `${panelHeaderMonoLabel.comfortableFontPx}px`,
    })
    unmount()

    // Avec defaultSizes [20, 58, 22], conteneur plus étroit pour garder la colonne centrale sous 480px (seuil narrow).
    render(
      <BrowserRouter>
        <div style={{ width: 760, height: 700 }}>
          <Dashboard />
        </div>
      </BrowserRouter>
    )

    await waitFor(() => {
      const titleNarrow = screen.getByTestId('right-panel-header-label')
      expect(titleNarrow).toHaveStyle({
        fontSize: `${panelHeaderMonoLabel.narrowFontPx}px`,
      })
    })
  })

  it('FR118 17.6 AC2: onglets segmentés centraux — title complet et pas de scroll horizontal document (Dashboard)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1024 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <div style={{ width: 720, height: 700 }}>
          <Dashboard />
        </div>
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    })

    // La navigation de sections est passée dans la barre supérieure (écran 1c) :
    // ses libellés sont vérifiés par `Header.section-nav.test.tsx`. Ce qui reste
    // ici, c'est l'invariant de largeur — aucun débordement horizontal à 720px.
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
      document.documentElement.clientWidth + 1
    )
  })

  it('mobile: accès à l’onglet Éditeur de Graphe (FR118 zones critiques)', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 320 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    await goToSection('graph')
    expect(screen.getByTestId('graph-editor')).toBeInTheDocument()
  })

  it('narrow 375px: panneau contexte en overlay dialog + fermeture explicite (FR120)', async () => {
    const user = userEvent.setup()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    await user.click(getOpenLeftPanelButton())
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /contexte gdd/i })).toHaveAttribute('aria-modal', 'true')
      expect(screen.getByTestId('narrow-drawer-backdrop')).toBeInTheDocument()
      expect(screen.getByTestId('context-selector')).toBeInTheDocument()
    })
  })

  it('narrow: Escape referme le drawer contexte (FR120 — équivalent clavier)', async () => {
    const user = userEvent.setup()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    await user.click(getOpenLeftPanelButton())
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /contexte gdd/i })).toBeInTheDocument()
    })

    await user.keyboard('{Escape}')

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /contexte gdd/i })).not.toBeInTheDocument()
      expect(screen.queryByTestId('narrow-drawer-backdrop')).not.toBeInTheDocument()
    })
  })

  it('narrow: fermeture drawer + section Éditer → Graphe sans overlay persistant (FR120)', async () => {
    const user = userEvent.setup()
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))

    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    await user.click(getOpenLeftPanelButton())
    await waitFor(() => {
      expect(screen.getByTestId('narrow-drawer-backdrop')).toBeInTheDocument()
    })
    await user.click(screen.getByRole('button', { name: /fermer le panneau contexte gdd/i }))
    await waitFor(() => {
      expect(screen.queryByTestId('narrow-drawer-backdrop')).not.toBeInTheDocument()
    })

    await goToSection('graph')
    expect(screen.getByTestId('graph-editor')).toBeInTheDocument()
    expect(screen.queryByTestId('narrow-drawer-backdrop')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('17.4 narrow: inset bas via visualViewport sur le drawer détails', async () => {
    const user = userEvent.setup()
    const listeners = { resize: new Set<EventListener>() }
    const vv = {
      height: 400,
      offsetTop: 0,
      width: 375,
      addEventListener: vi.fn((ev: string, fn: EventListener) => {
        if (ev === 'resize') listeners.resize.add(fn)
      }),
      removeEventListener: vi.fn(),
    }
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true, writable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true, writable: true })
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
    window.dispatchEvent(new Event('resize'))


    render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )

    await waitFor(() => {
      expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
    })

    await user.click(getOpenRightPanelButton())
    await waitFor(() => {
      expect(screen.getByTestId('narrow-drawer-right')).toBeInTheDocument()
    })

    const slot = screen.getByTestId('narrow-drawer-scroll-slot')
    await waitFor(() => {
      expect(slot).toHaveStyle({ paddingBottom: '400px' })
    })
  })

  it('17.4 narrow: focus champ dans un drawer appelle scrollIntoView', async () => {
    const user = userEvent.setup()
    const scrollIntoViewMock = vi.fn()
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    try {
      Object.defineProperty(Element.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: scrollIntoViewMock,
      })

      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 })
      Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: 800 })
      window.dispatchEvent(new Event('resize'))



      render(
        <BrowserRouter>
          <TestShellKeyboardFocus>
            <Dashboard />
          </TestShellKeyboardFocus>
        </BrowserRouter>
      )

      await waitFor(() => {
        expect(screen.queryByTestId('context-selector')).not.toBeInTheDocument()
      })

      // Le panneau Prompt n'a plus de champ focusable depuis 1c (la bascule
      // brut/structure est un lien). Le champ de recherche du drawer contexte GDD
      // couvre le meme invariant : un champ focalise dans un drawer se ramene a l'ecran.
      await user.click(getOpenLeftPanelButton())
      await waitFor(() => {
        expect(screen.getByRole('dialog', { name: /contexte gdd/i })).toBeInTheDocument()
      })

      const searchField = await screen.findByPlaceholderText(/rechercher/i)
      searchField.focus()
      expect(scrollIntoViewMock).toHaveBeenCalled()
    } finally {
      if (desc) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', desc)
      } else {
        Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      }
    }
  })

})


/**
 * Menus de la toolbar sur bureau : les outils s'ouvrent dans l'inspecteur, et un nouveau nœud
 * apparaît dans la zone visible.
 *
 * Régression recette : les entrées du menu Qualités basculaient un état que seul le rendu
 * étroit lit, donc rien ne se passait sur bureau.
 *
 * Story 20.15 : dans une scène, « Actions ▾ » ouvre les trois fenêtres ponctuelles (Simulation
 * flow, Systèmes de jeu, Règles de contexte).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactFlowInstance } from 'reactflow'
import { useAuthStore } from '../store/authStore'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { useUiLayoutStore } from '../store/uiLayoutStore'
import { makeMockToolbar, renderGraphEditorHeader } from './graphEditorHeaderTestUtils'

vi.mock('../api/graph', () => ({
  loadGraph: vi.fn(),
  saveGraph: vi.fn(),
  saveGraphAndWrite: vi.fn(),
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
  calculateLayout: vi.fn(),
}))

describe('GraphEditorHeader — menus sur bureau', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'camille', role: 'writer', is_active: true } })
    useGraphStore.getState().resetGraph()
    useUiLayoutStore.setState({ inspectorTab: 'node' })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    useGraphViewStore.getState().registerCanvasElement(null)
    useGraphViewStore.getState().registerReactFlowInstance(null)
  })

  it.each([
    ['btn-quality-llm', 'quality'],
    ['btn-ai-slop', 'slop'],
    ['btn-cost-breakdown', 'cost'],
  ] as const)('%s ouvre l’onglet %s de l’inspecteur', async (buttonId, tab) => {
    const user = userEvent.setup()
    const setShowQualityLlmPanel = vi.fn()
    const setShowAiSlopPanel = vi.fn()
    const setShowCostBreakdown = vi.fn()
    renderGraphEditorHeader({
      narrow: false,
      inspectorAvailable: true,
      toolbar: makeMockToolbar({
        showValidationToolsDropdown: true,
        setShowQualityLlmPanel,
        setShowAiSlopPanel,
        setShowCostBreakdown,
      }),
    })

    await user.click(screen.getByTestId(buttonId))

    expect(useUiLayoutStore.getState().inspectorTab).toBe(tab)
    expect(setShowQualityLlmPanel).not.toHaveBeenCalled()
    expect(setShowAiSlopPanel).not.toHaveBeenCalled()
    expect(setShowCostBreakdown).not.toHaveBeenCalled()
  })

  it('recliquer sur l’entrée garde l’onglet ouvert', async () => {
    const user = userEvent.setup()
    useUiLayoutStore.setState({ inspectorTab: 'quality' })
    renderGraphEditorHeader({
      narrow: false,
      inspectorAvailable: true,
      toolbar: makeMockToolbar({ showValidationToolsDropdown: true }),
    })

    await user.click(screen.getByTestId('btn-quality-llm'))

    expect(useUiLayoutStore.getState().inspectorTab).toBe('quality')
  })

  it('sans inspecteur, l’entrée garde son panneau flottant', async () => {
    const user = userEvent.setup()
    const setShowAiSlopPanel = vi.fn()
    renderGraphEditorHeader({
      narrow: false,
      inspectorAvailable: false,
      toolbar: makeMockToolbar({ showValidationToolsDropdown: true, setShowAiSlopPanel }),
    })

    await user.click(screen.getByTestId('btn-ai-slop'))

    expect(setShowAiSlopPanel).toHaveBeenCalledTimes(1)
    expect(useUiLayoutStore.getState().inspectorTab).toBe('node')
  })

  it('« Nouveau nœud » pose le nœud au centre de la vue et n’empile qu’un snapshot', async () => {
    const user = userEvent.setup()
    const canvas = document.createElement('div')
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 800,
    } as DOMRect)
    useGraphViewStore.getState().registerCanvasElement(canvas)
    useGraphViewStore.getState().registerReactFlowInstance({
      screenToFlowPosition: ({ x, y }: { x: number; y: number }) => ({ x: x + 4000, y: y + 2000 }),
    } as unknown as ReactFlowInstance)
    renderGraphEditorHeader({
      narrow: false,
      inspectorAvailable: true,
      toolbar: makeMockToolbar({
        showActionsDropdown: true,
        reactFlowInstance: useGraphViewStore.getState().reactFlowInstance,
      }),
    })

    await user.click(screen.getByTestId('btn-new-manual-node'))

    const [created] = useGraphStore.getState().nodes
    expect(created.position).toEqual({ x: 4500 - 140, y: 2400 - 60 })
    expect(useGraphStore.getState().selectedNodeId).toBe(created.id)
    expect(useGraphStore.getState().undoStack).toHaveLength(1)
  })

  it.each([false, true])(
    'scène (canvas masqué : %s) : Actions ▾ ouvre Simulation flow, Systèmes de jeu et Règles de contexte',
    async (canvasHidden) => {
      const user = userEvent.setup()
      const slot = document.createElement('div')
      document.body.appendChild(slot)
      const setShowFlowSimulationPanel = vi.fn()
      const setShowGameSystemsIntegrationPanel = vi.fn()
      const setShowContextRulesModal = vi.fn()
      const revealCanvas = vi.fn()
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        cb(0)
        return 0
      })
      renderGraphEditorHeader({
        narrow: false,
        inspectorAvailable: false,
        canOpenGraphActions: true,
        activeDialogueFilename: 'forgeron.json',
        scene: { viewBarSlot: slot, canvasHidden, revealCanvas },
        toolbar: makeMockToolbar({
          showActionsDropdown: true,
          setShowFlowSimulationPanel,
          setShowGameSystemsIntegrationPanel,
          setShowContextRulesModal,
        }),
      })
      const menu = within(slot).getByRole('menu')
      const labels = within(menu).getAllByRole('menuitem').map((item) => item.textContent)
      expect(labels).toEqual(expect.arrayContaining(['Simulation flow', 'Systèmes de jeu', 'Règles de contexte']))
      expect(labels.indexOf('Règles de contexte')).toBe(labels.indexOf('Systèmes de jeu') + 1)

      await user.click(within(menu).getByRole('menuitem', { name: 'Simulation flow' }))
      expect(setShowFlowSimulationPanel).toHaveBeenCalledTimes(1)
      await user.click(within(menu).getByTestId('btn-game-systems-integration-panel'))
      expect(setShowGameSystemsIntegrationPanel).toHaveBeenCalledTimes(1)
      revealCanvas.mockClear()
      await user.click(within(menu).getByTestId('btn-context-rules'))
      expect(setShowContextRulesModal).toHaveBeenCalledWith(true)
      // Une fenêtre au-dessus de la scène : le graphe n'a pas à se montrer.
      expect(revealCanvas).not.toHaveBeenCalled()
      slot.remove()
    },
  )

  it('invité : « Règles de contexte » reste grisé (l’éditeur écrit les règles)', () => {
    const setShowContextRulesModal = vi.fn()
    renderGraphEditorHeader({
      narrow: false,
      inspectorAvailable: false,
      canEditGraph: false,
      canOpenGraphActions: true,
      toolbar: makeMockToolbar({ showActionsDropdown: true, setShowContextRulesModal }),
    })
    expect(screen.getByTestId('btn-context-rules')).toBeDisabled()
  })
})

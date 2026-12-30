/**
 * « Actions ▾ » et palette CTRL+K (story 20.25, lot C) : une seule liste de commandes rend le
 * menu et se publie dans la palette — mêmes commandes disponibles, même effet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { GENERAL_SHORTCUTS } from '../../utils/generalShortcuts'
import {
  GRAPH_ACTIONS_PALETTE_SOURCE,
  useGraphToolbarMenuItems,
  type GraphToolbarMenuItemsParams,
} from './useGraphToolbarMenuItems'

function params(overrides: Partial<GraphToolbarMenuItemsParams> = {}): GraphToolbarMenuItemsParams {
  const setter = () => vi.fn()
  return {
    hasActiveDialogue: true,
    sceneBlocked: null,
    readOnlyReason: null,
    sampleReason: null,
    phone: false,
    canvasHidden: false,
    revealCanvas: vi.fn(),
    onOpenPlayView: vi.fn(),
    hasNodes: true,
    selectedNodeId: 'START',
    reactFlowInstance: {} as GraphToolbarMenuItemsParams['reactFlowInstance'],
    setShowActionsDropdown: setter(),
    setShowJumpToNodeModal: setter(),
    handleOpenExportDialog: vi.fn(),
    handleExportUnity: vi.fn(),
    handlePreviewExport: vi.fn(),
    setShowFiltersPanel: setter(),
    setShowFlowSimulationPanel: setter(),
    setShowGameSystemsIntegrationPanel: setter(),
    setShowContextRulesModal: setter(),
    setShowValidationToolsDropdown: setter(),
    setShowQualityLlmPanel: setter(),
    setShowAiSlopPanel: setter(),
    setShowContextDroppingPanel: setter(),
    handleToggleSchemaValidation: vi.fn(),
    setShowCostBreakdown: setter(),
    foldQuality: false,
    ...overrides,
  }
}

const published = () => useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE] ?? []

describe('useGraphToolbarMenuItems — palette', () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: true, user: { id: 'w', username: 'marc', role: 'writer', is_active: true } })
    useCommandPaletteStore.setState({ commandSources: {} })
  })
  afterEach(() => vi.clearAllMocks())

  it('chaque commande disponible du menu est publiée, avec son raccourci de la table', () => {
    const p = params()
    const { result } = renderHook(() => useGraphToolbarMenuItems(p))
    render(<div role="menu">{result.current.renderActionsMenuItems()}</div>)

    const enabledMenu = screen
      .getAllByRole('menuitem')
      .filter((item) => !(item as HTMLButtonElement).disabled)
      .map((item) => item.textContent)
    expect(enabledMenu).toEqual([
      'Nouvelle réplique',
      'Générer une réplique',
      'Aller à une réplique (CTRL+J)',
      'Exporter en image (PNG/SVG)',
      'Export Unity',
      "Aperçu de l'export",
      'Filtres',
      'Vérifier les chemins',
      'Systèmes de jeu',
      'Règles de contexte',
    ])
    expect(published().map((c) => c.label)).toEqual([
      'Nouvelle réplique',
      'Générer une réplique',
      'Aller à une réplique',
      'Exporter en image (PNG/SVG)',
      'Export Unity',
      "Aperçu de l'export",
      'Filtres',
      'Vérifier les chemins',
      'Systèmes de jeu',
      'Règles de contexte',
    ])
    const table = GENERAL_SHORTCUTS.flatMap((s) => s.keys)
    for (const command of published()) {
      if (command.shortcut) expect(table).toContain(command.shortcut)
    }
  })

  it('même effet depuis le menu et depuis la palette', () => {
    const p = params()
    const { result } = renderHook(() => useGraphToolbarMenuItems(p))
    render(<div role="menu">{result.current.renderActionsMenuItems()}</div>)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Export Unity' }))
    published().find((c) => c.id === 'graph.export-unity')?.run()
    expect(p.handleExportUnity).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Aller à une réplique (CTRL+J)' }))
    published().find((c) => c.id === 'graph.jump-to-node')?.run()
    expect(p.setShowJumpToNodeModal).toHaveBeenNthCalledWith(1, true)
    expect(p.setShowJumpToNodeModal).toHaveBeenNthCalledWith(2, true)
  })

  it('« Nouvelle réplique » : la carte seule sélectionnée, sa réplique demandée à la carte (story 18.9)', () => {
    useGraphViewStore.getState().clearNodeEditRequest()
    useGraphStore.getState().resetGraph()
    try {
      renderHook(() => useGraphToolbarMenuItems(params({ reactFlowInstance: null })))
      published().find((c) => c.id === 'graph.new-node')?.run()
      const { nodes, selectedNodeIds } = useGraphStore.getState()
      expect(nodes).toHaveLength(1)
      expect(selectedNodeIds).toEqual([nodes[0].id])
      expect(useGraphViewStore.getState().nodeEditRequest).toBe(nodes[0].id)
    } finally {
      useGraphViewStore.getState().clearNodeEditRequest()
      useGraphStore.getState().resetGraph()
    }
  })

  it('sans écriture ou sans sélection : les commandes d’écriture et « Générer une réplique » ne sont pas listées', () => {
    renderHook(() => useGraphToolbarMenuItems(params({ sceneBlocked: 'La scène se charge.' })))
    expect(published().map((c) => c.id)).not.toContain('graph.new-node')
    expect(published().map((c) => c.id)).not.toContain('graph.generate-node')

    useCommandPaletteStore.setState({ commandSources: {} })
    renderHook(() => useGraphToolbarMenuItems(params({ selectedNodeId: null })))
    expect(published().map((c) => c.id)).toContain('graph.new-node')
    expect(published().map((c) => c.id)).not.toContain('graph.generate-node')
  })

  it.each([
    ['aucune scène', { hasActiveDialogue: false, sceneBlocked: 'Aucune scène chargée.', hasNodes: false, selectedNodeId: null, reactFlowInstance: null }],
    ['chargement', { sceneBlocked: 'La scène se charge.' }],
    ['scène vide', { hasNodes: false, selectedNodeId: null }],
    ['téléphone', { phone: true }],
  ] as const)('%s : une entrée inactive d’Actions ▾ ou de Qualités ▾ dit pourquoi', (_state, overrides) => {
    const { result } = renderHook(() => useGraphToolbarMenuItems(params(overrides)))
    render(
      <div role="menu">
        {result.current.renderActionsMenuItems()}
        {result.current.renderQualityMenuItems()}
      </div>,
    )
    const inactive = screen.getAllByRole('menuitem').filter((item) => item.matches(':disabled, [aria-disabled="true"]'))
    expect(inactive.length).toBeGreaterThan(0)
    expect(inactive.filter((item) => !/\p{L}{2}/u.test(document.getElementById(item.getAttribute('aria-describedby') ?? '')?.textContent ?? '')).map((item) => item.textContent)).toEqual([])
  })

  it('canvas masqué (vue Script) : sans export image ; les actions montrent le graphe puis s’exécutent, sauf l’export Unity', () => {
    const frames: FrameRequestCallback[] = []
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback)
      return frames.length
    })
    const revealCanvas = vi.fn()
    const p = params({ canvasHidden: true, revealCanvas })
    renderHook(() => useGraphToolbarMenuItems(p))
    const ids = published().map((c) => c.id)
    expect(ids).not.toContain('graph.export-image')

    published().find((c) => c.id === 'graph.jump-to-node')?.run()
    expect(revealCanvas).toHaveBeenCalledTimes(1)
    expect(p.setShowJumpToNodeModal).not.toHaveBeenCalled()
    frames.splice(0).forEach((frame) => frame(0))
    expect(p.setShowJumpToNodeModal).toHaveBeenCalledWith(true)

    published().find((c) => c.id === 'graph.export-unity')?.run()
    expect(p.handleExportUnity).toHaveBeenCalledTimes(1)
    expect(revealCanvas).toHaveBeenCalledTimes(1)
    raf.mockRestore()
  })

  it('« Versions de la scène » (10.5) : menu et palette, sans quitter le Script ni droit d’écriture', () => {
    const revealCanvas = vi.fn()
    const onSceneVersions = vi.fn()
    renderHook(() => useGraphToolbarMenuItems(params({ onSceneVersions, sceneBlocked: 'La scène se charge.', canvasHidden: true, revealCanvas })))
    const command = published().find((c) => c.id === 'graph.scene-versions')
    expect(command?.label).toBe('Versions de la scène')
    command?.run()
    expect(onSceneVersions).toHaveBeenCalledTimes(1)
    expect(revealCanvas).not.toHaveBeenCalled()
  })

  it('au démontage, la source est retirée', () => {
    const { unmount } = renderHook(() => useGraphToolbarMenuItems(params()))
    expect(published().length).toBeGreaterThan(0)
    unmount()
    expect(useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE]).toBeUndefined()
  })
})

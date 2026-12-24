/**
 * « Actions ▾ » et palette CTRL+K (story 20.25, lot C) : une seule liste de commandes rend le
 * menu et, dans une scène, se publie dans la palette — mêmes commandes disponibles, même effet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import type { Node } from 'reactflow'
import { useAuthStore } from '../../store/authStore'
import { useCommandPaletteStore } from '../../store/commandPaletteStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { GENERAL_SHORTCUTS } from '../shared/generalShortcuts'
import {
  GRAPH_ACTIONS_PALETTE_SOURCE,
  useGraphToolbarMenuItems,
  type GraphToolbarMenuItemsParams,
} from './useGraphToolbarMenuItems'
import type { GraphToolbarChromeTokens } from './graphToolbarTypes'

const node: Node = { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: { line: 'Salut' } }

function params(overrides: Partial<GraphToolbarMenuItemsParams> = {}): GraphToolbarMenuItemsParams {
  const setter = () => vi.fn()
  return {
    chrome: { dropdownItemPadding: '4px', dropdownItemFontSizeRem: 0.9 } as unknown as GraphToolbarChromeTokens,
    hasActiveDialogue: true,
    canEditGraph: true,
    publishToPalette: true,
    inspectorAvailable: false,
    nodes: [node],
    selectedNodeId: 'START',
    createEmptyNode: vi.fn(() => ({ ...node, id: 'node-new' })),
    addNode: vi.fn(),
    setSelectedNode: vi.fn(),
    reactFlowInstance: {} as GraphToolbarMenuItemsParams['reactFlowInstance'],
    setShowActionsDropdown: setter(),
    setShowJumpToNodeModal: setter(),
    handleOpenExportDialog: vi.fn(),
    handleExportUnity: vi.fn(),
    handlePreviewExport: vi.fn(),
    setShowFiltersPanel: setter(),
    setShowFlowSimulationPanel: setter(),
    showFlowSimulationPanel: false,
    setShowGameSystemsIntegrationPanel: setter(),
    showGameSystemsIntegrationPanel: false,
    setShowValidationToolsDropdown: setter(),
    setShowQualityLlmPanel: setter(),
    showQualityLlmPanel: false,
    setShowAiSlopPanel: setter(),
    showAiSlopPanel: false,
    setShowContextDroppingPanel: setter(),
    showContextDroppingPanel: false,
    handleToggleSchemaValidation: vi.fn(),
    showSchemaValidationPanel: false,
    setShowCostBreakdown: setter(),
    showCostBreakdown: false,
    ...overrides,
  }
}

const published = () => useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE] ?? []

describe('useGraphToolbarMenuItems — palette', () => {
  beforeEach(() => useCommandPaletteStore.setState({ commandSources: {} }))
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
      'Nouveau nœud',
      'Générer nœud',
      'Aller à un nœud (Ctrl+J)',
      'Exporter en image (PNG/SVG)',
      'Export Unity',
      'Prévisualiser export',
      'Filtres',
      'Simulation flow',
      'Systèmes de jeu',
    ])
    expect(published().map((c) => c.label)).toEqual([
      'Nouveau nœud',
      'Générer nœud',
      'Aller à une réplique',
      'Exporter en image (PNG/SVG)',
      'Export Unity',
      'Prévisualiser export',
      'Filtres',
      'Simulation flow',
      'Systèmes de jeu',
    ])
    const table = GENERAL_SHORTCUTS.flatMap((s) => s.keys)
    for (const command of published()) {
      if (command.shortcut) expect(table).toContain(command.shortcut)
    }
  })

  it('« Coûts » : pour un compte, jamais pour un invité (story 13.1)', () => {
    const { user, isAuthenticated } = useAuthStore.getState()
    const costs = (role: 'writer' | 'guest') => {
      useAuthStore.setState({ isAuthenticated: true, user: { id: role, username: role, role, is_active: true } })
      const { result } = renderHook(() => useGraphToolbarMenuItems(params({ inspectorAvailable: true })))
      const { unmount } = render(<div>{result.current.renderQualityMenuItems()}</div>)
      const shown = screen.queryByTestId('btn-cost-breakdown') !== null
      unmount()
      return shown
    }
    try {
      expect([costs('writer'), costs('guest')]).toEqual([true, false])
    } finally {
      useAuthStore.setState({ user, isAuthenticated })
    }
  })

  it('même effet depuis le menu et depuis la palette', () => {
    const p = params()
    const { result } = renderHook(() => useGraphToolbarMenuItems(p))
    render(<div role="menu">{result.current.renderActionsMenuItems()}</div>)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Export Unity' }))
    published().find((c) => c.id === 'graph.export-unity')?.run()
    expect(p.handleExportUnity).toHaveBeenCalledTimes(2)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Aller à un nœud (Ctrl+J)' }))
    published().find((c) => c.id === 'graph.jump-to-node')?.run()
    expect(p.setShowJumpToNodeModal).toHaveBeenNthCalledWith(1, true)
    expect(p.setShowJumpToNodeModal).toHaveBeenNthCalledWith(2, true)
  })

  it('« Nouveau nœud » en scène : la carte seule sélectionnée, sa réplique demandée à la carte (story 18.9)', () => {
    useUiLayoutStore.setState({ textCards: true })
    useGraphViewStore.getState().clearNodeEditRequest()
    try {
      const p = params()
      renderHook(() => useGraphToolbarMenuItems(p))
      published().find((c) => c.id === 'graph.new-node')?.run()
      expect(p.addNode).toHaveBeenCalledTimes(1)
      expect(useGraphStore.getState().selectedNodeIds).toEqual(['node-new'])
      expect(useGraphViewStore.getState().nodeEditRequest).toBe('node-new')
      expect(p.setSelectedNode).not.toHaveBeenCalled()
    } finally {
      useUiLayoutStore.setState({ textCards: false })
      useGraphViewStore.getState().clearNodeEditRequest()
      useGraphStore.getState().clearSelection()
    }
  })

  it('« Nouveau nœud » hors scène : demande d’édition au panneau, puis sélection (inchangé)', () => {
    useGraphViewStore.getState().clearNodeEditRequest()
    const p = params()
    renderHook(() => useGraphToolbarMenuItems(p))
    published().find((c) => c.id === 'graph.new-node')?.run()
    expect(p.setSelectedNode).toHaveBeenCalledWith('node-new')
    expect(useGraphViewStore.getState().nodeEditRequest).toBe('node-new')
    useGraphViewStore.getState().clearNodeEditRequest()
  })

  it('invité ou sans sélection : les commandes d’écriture et « Générer nœud » ne sont pas listées', () => {
    renderHook(() => useGraphToolbarMenuItems(params({ canEditGraph: false })))
    expect(published().map((c) => c.id)).not.toContain('graph.new-node')
    expect(published().map((c) => c.id)).not.toContain('graph.generate-node')

    useCommandPaletteStore.setState({ commandSources: {} })
    renderHook(() => useGraphToolbarMenuItems(params({ selectedNodeId: null })))
    expect(published().map((c) => c.id)).toContain('graph.new-node')
    expect(published().map((c) => c.id)).not.toContain('graph.generate-node')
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
    renderHook(() => useGraphToolbarMenuItems(params({ onSceneVersions, canEditGraph: false, canvasHidden: true, revealCanvas })))
    const command = published().find((c) => c.id === 'graph.scene-versions')
    expect(command?.label).toBe('Versions de la scène')
    command?.run()
    expect(onSceneVersions).toHaveBeenCalledTimes(1)
    expect(revealCanvas).not.toHaveBeenCalled()
  })

  it('hors scène rien n’est publié ; au démontage la source est retirée', () => {
    const outside = renderHook(() => useGraphToolbarMenuItems(params({ publishToPalette: false })))
    expect(published()).toEqual([])
    outside.unmount()

    const inside = renderHook(() => useGraphToolbarMenuItems(params()))
    expect(published().length).toBeGreaterThan(0)
    inside.unmount()
    expect(useCommandPaletteStore.getState().commandSources[GRAPH_ACTIONS_PALETTE_SOURCE]).toBeUndefined()
  })
})

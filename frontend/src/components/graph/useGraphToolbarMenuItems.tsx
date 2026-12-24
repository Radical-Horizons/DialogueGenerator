/**
 * Items des menus Actions et Qualités de la toolbar graphe (Story 17.9).
 */
import { useCallback, useMemo, type CSSProperties } from 'react'
import type { Node, ReactFlowInstance } from 'reactflow'
import { theme } from '../../theme'
import { useGraphViewStore } from '../../store/graphViewStore'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useUiLayoutStore, type InspectorTab } from '../../store/uiLayoutStore'
import { manualNodePositionInView } from '../../utils/manualNodePlacement'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { usePublishPaletteCommands } from '../scene/palette/paletteCommands'
import { SCENE_VERSIONS_LABELS } from '../scene/versions/sceneVersionsLabels'
import { GRAPH_SHORTCUT_KEYS } from './graphToolbarConstants'
import { enterCreatedTextCard } from './enterTextCard'
import type { GraphToolbarChromeTokens } from './graphToolbarTypes'

/**
 * Une commande d'« Actions ▾ » : une seule description rend le menu et, dans une scène,
 * se publie dans la palette CTRL+K (story 20.25, lot C).
 */
export interface GraphActionDescriptor {
  id: string
  /** Libellé du menu. */
  label: string
  /** Libellé de la palette, s'il diffère (board `Palette`). */
  paletteLabel?: string
  /** Clé de `generalShortcuts.ts`. */
  shortcut?: string
  /** Utilisable maintenant ; sinon grisée dans le menu et absente de la palette. */
  enabled: boolean
  active?: boolean
  testId?: string
  title?: string
  ariaLabel?: string
  run: () => void
}

export const GRAPH_ACTIONS_PALETTE_SOURCE = 'graph-actions'
const NO_COMMANDS: readonly PaletteCommand[] = []

/** Commandes disponibles d'« Actions ▾ », telles que la palette les liste. */
export function graphActionsToPaletteCommands(actions: readonly GraphActionDescriptor[]): PaletteCommand[] {
  return actions
    .filter((action) => action.enabled)
    .map((action) => ({
      id: `graph.${action.id}`,
      label: action.paletteLabel ?? action.label,
      shortcut: action.shortcut,
      run: action.run,
    }))
}

export interface GraphToolbarMenuItemsParams {
  chrome: GraphToolbarChromeTokens
  hasActiveDialogue: boolean
  /** Écriture possible (pas invité, dialogue chargé) : sinon « Nouveau nœud » et « Générer nœud » sont grisés. */
  canEditGraph?: boolean
  /** Vue Graphe d'une scène : les commandes disponibles se publient dans la palette CTRL+K. */
  publishToPalette?: boolean
  /**
   * Canvas masqué (vue Script d'une scène) : pas d'export PNG/SVG, qui photographie le canvas ;
   * les autres commandes s'ouvrent dans le graphe, qu'on montre d'abord (`revealCanvas`).
   */
  canvasHidden?: boolean
  revealCanvas?: () => void
  /** Bureau : l'inspecteur est visible, les outils s'y ouvrent au lieu d'une fenêtre flottante. */
  inspectorAvailable: boolean
  onToggleDialoguePreview?: () => void
  nodes: Node[]
  selectedNodeId: string | null
  createEmptyNode: (position: { x: number; y: number }) => Node
  addNode: (node: Node) => void
  setSelectedNode: (id: string | null) => void
  reactFlowInstance: ReactFlowInstance | null
  setShowActionsDropdown: (next: boolean | ((v: boolean) => boolean)) => void
  setShowJumpToNodeModal: (next: boolean | ((v: boolean) => boolean)) => void
  handleOpenExportDialog: () => void
  handleExportUnity: () => void | Promise<void>
  handlePreviewExport: () => void | Promise<void>
  setShowFiltersPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowFlowSimulationPanel: (next: boolean | ((v: boolean) => boolean)) => void
  showFlowSimulationPanel: boolean
  setShowGameSystemsIntegrationPanel: (next: boolean | ((v: boolean) => boolean)) => void
  showGameSystemsIntegrationPanel: boolean
  /** Fenêtre « Règles de contexte » (story 20.15) ; absente, l'entrée n'est pas proposée. */
  setShowContextRulesModal?: (next: boolean | ((v: boolean) => boolean)) => void
  showContextRulesModal?: boolean
  /**
   * Fenêtre « Renommer une mécanique… » (story 20.19 lot B) ; absente (hors scène, invité, lecture
   * seule, téléphone), l'entrée n'est pas proposée.
   */
  onRenameMechanic?: () => void
  /** Tiroir « Versions de la scène » (story 10.5) ; absent hors scène et au téléphone. */
  onSceneVersions?: () => void
  setShowValidationToolsDropdown: (next: boolean | ((v: boolean) => boolean)) => void
  setShowQualityLlmPanel: (next: boolean | ((v: boolean) => boolean)) => void
  showQualityLlmPanel: boolean
  setShowAiSlopPanel: (next: boolean | ((v: boolean) => boolean)) => void
  showAiSlopPanel: boolean
  setShowContextDroppingPanel: (next: boolean | ((v: boolean) => boolean)) => void
  showContextDroppingPanel: boolean
  handleToggleSchemaValidation: () => void
  showSchemaValidationPanel: boolean
  setShowCostBreakdown: (next: boolean | ((v: boolean) => boolean)) => void
  showCostBreakdown: boolean
}

function dropdownItemStyle(
  chrome: GraphToolbarChromeTokens,
  active: boolean,
  disabled: boolean
): CSSProperties {
  return {
    display: 'block',
    width: '100%',
    padding: chrome.dropdownItemPadding,
    border: 'none',
    background: active ? theme.button.default.background : 'transparent',
    color: disabled ? theme.text.secondary : theme.text.primary,
    textAlign: 'left',
    fontSize: `${chrome.dropdownItemFontSizeRem}rem`,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
  }
}

/** Callbacks menu Actions + Qualités pour GraphActionsDropdown. */
export function useGraphToolbarMenuItems(params: GraphToolbarMenuItemsParams) {
  const {
    chrome,
    hasActiveDialogue,
    canEditGraph = true,
    publishToPalette = false,
    canvasHidden = false,
    revealCanvas,
    onRenameMechanic,
    onSceneVersions,
    inspectorAvailable,
    onToggleDialoguePreview,
    nodes,
    selectedNodeId,
    createEmptyNode,
    addNode,
    setSelectedNode,
    reactFlowInstance,
    setShowActionsDropdown,
    setShowJumpToNodeModal,
    handleOpenExportDialog,
    handleExportUnity,
    handlePreviewExport,
    setShowFiltersPanel,
    setShowFlowSimulationPanel,
    showFlowSimulationPanel,
    setShowGameSystemsIntegrationPanel,
    showGameSystemsIntegrationPanel,
    setShowContextRulesModal,
    showContextRulesModal = false,
    setShowValidationToolsDropdown,
    setShowQualityLlmPanel,
    showQualityLlmPanel,
    setShowAiSlopPanel,
    showAiSlopPanel,
    setShowContextDroppingPanel,
    showContextDroppingPanel,
    handleToggleSchemaValidation,
    showSchemaValidationPanel,
    setShowCostBreakdown,
    showCostBreakdown,
  } = params

  const isGuest = useAuthStore(selectIsGuest)
  const inspectorTab = useUiLayoutStore((s) => s.inspectorTab)
  const qualityActive = inspectorAvailable ? inspectorTab === 'quality' : showQualityLlmPanel
  const slopActive = inspectorAvailable ? inspectorTab === 'slop' : showAiSlopPanel
  const costActive = inspectorAvailable ? inspectorTab === 'cost' : showCostBreakdown

  const openToolPanel = useCallback(
    (tab: InspectorTab, setFloatingOpen: (next: (v: boolean) => boolean) => void) => {
      setShowValidationToolsDropdown(false)
      if (inspectorAvailable) {
        useUiLayoutStore.getState().setInspectorTab(tab)
      } else {
        setFloatingOpen((v) => !v)
      }
    },
    [inspectorAvailable, setShowValidationToolsDropdown]
  )

  const allActionDescriptors = useMemo<GraphActionDescriptor[]>(
    () => [
      {
        id: 'new-node',
        label: 'Nouveau nœud',
        testId: 'btn-new-manual-node',
        enabled: canEditGraph,
        run: () => {
          const count = nodes.filter((n) => n.type === 'dialogueNode').length
          const position = manualNodePositionInView(
            reactFlowInstance,
            useGraphViewStore.getState().canvasElement,
            count
          )
          const node = createEmptyNode(position)
          addNode(node)
          // En scène : la carte seule sélectionnée, curseur dans sa réplique (story 18.9).
          if (enterCreatedTextCard(node.id)) return
          // Avant la sélection : l'inspecteur lit la demande au changement de nœud.
          useGraphViewStore.getState().requestNodeEdit(node.id)
          setSelectedNode(node.id)
        },
      },
      {
        id: 'generate-node',
        label: 'Générer nœud',
        enabled: canEditGraph && Boolean(selectedNodeId),
        run: () => {
          if (selectedNodeId) useGraphViewStore.getState().requestWriteSlot(selectedNodeId)
        },
      },
      {
        id: 'jump-to-node',
        label: 'Aller à un nœud (Ctrl+J)',
        paletteLabel: 'Aller à une réplique',
        shortcut: GRAPH_SHORTCUT_KEYS.jumpToNode,
        enabled: true,
        run: () => setShowJumpToNodeModal(true),
      },
      {
        id: 'export-image',
        label: 'Exporter en image (PNG/SVG)',
        title: 'Exporter le graphe en image (PNG ou SVG)',
        enabled: Boolean(reactFlowInstance),
        run: handleOpenExportDialog,
      },
      {
        id: 'export-unity',
        label: 'Export Unity',
        testId: 'btn-export-unity',
        title: 'Exporter le dialogue au format Unity JSON',
        ariaLabel: 'Export Unity',
        enabled: nodes.length > 0,
        run: () => void handleExportUnity(),
      },
      {
        id: 'preview-export',
        label: 'Prévisualiser export',
        testId: 'btn-preview-export',
        title: "Prévisualiser l'export Unity avant téléchargement",
        ariaLabel: 'Prévisualiser export',
        enabled: nodes.length > 0,
        run: () => void handlePreviewExport(),
      },
      {
        id: 'filters',
        label: 'Filtres',
        testId: 'btn-filters-panel',
        enabled: hasActiveDialogue,
        run: () => setShowFiltersPanel((v) => !v),
      },
      {
        id: 'flow-simulation',
        label: 'Simulation flow',
        enabled: hasActiveDialogue,
        active: showFlowSimulationPanel,
        run: () => setShowFlowSimulationPanel((v) => !v),
      },
      {
        id: 'game-systems',
        label: 'Systèmes de jeu',
        testId: 'btn-game-systems-integration-panel',
        title: 'Afficher les systèmes de jeu utilisables dans les dialogues (FR94)',
        enabled: hasActiveDialogue,
        active: showGameSystemsIntegrationPanel,
        run: () => setShowGameSystemsIntegrationPanel((v) => !v),
      },
      ...(setShowContextRulesModal
        ? [
            {
              id: 'context-rules',
              label: 'Règles de contexte',
              testId: 'btn-context-rules',
              title: 'Règles de sélection du contexte GDD (fenêtre)',
              // L'éditeur écrit les règles : jamais pour l'invité (lecture seule).
              enabled: canEditGraph,
              active: showContextRulesModal,
              run: () => setShowContextRulesModal(true),
            },
          ]
        : []),
      ...(onRenameMechanic
        ? [
            {
              id: 'rename-mechanic',
              label: 'Renommer une mécanique…',
              testId: 'btn-rename-mechanic',
              title: 'Renommer un trait, une compétence ou un flag, dans cette scène ou dans toutes',
              enabled: canEditGraph && hasActiveDialogue,
              run: onRenameMechanic,
            },
          ]
        : []),
      ...(onSceneVersions
        ? [
            {
              id: 'scene-versions',
              label: SCENE_VERSIONS_LABELS.title,
              testId: 'btn-scene-versions',
              title: 'Relire, nommer ou restaurer un état précédent de la scène entière',
              enabled: hasActiveDialogue,
              run: onSceneVersions,
            },
          ]
        : []),
    ],
    [
      onRenameMechanic,
      onSceneVersions,
      addNode,
      canEditGraph,
      createEmptyNode,
      handleExportUnity,
      handlePreviewExport,
      handleOpenExportDialog,
      hasActiveDialogue,
      nodes,
      reactFlowInstance,
      selectedNodeId,
      setSelectedNode,
      setShowFiltersPanel,
      setShowFlowSimulationPanel,
      setShowContextRulesModal,
      setShowGameSystemsIntegrationPanel,
      setShowJumpToNodeModal,
      showContextRulesModal,
      showFlowSimulationPanel,
      showGameSystemsIntegrationPanel,
    ]
  )

  const actionDescriptors = useMemo<GraphActionDescriptor[]>(() => {
    if (!canvasHidden) return allActionDescriptors
    return allActionDescriptors
      .filter((action) => action.id !== 'export-image')
      .map((action) =>
        // Ces commandes ne regardent pas le canvas : rien à montrer.
        action.id === 'export-unity' ||
        action.id === 'context-rules' ||
        action.id === 'rename-mechanic' ||
        action.id === 'scene-versions' ||
        !revealCanvas
          ? action
          : {
              ...action,
              run: () => {
                revealCanvas()
                // Le canvas mesure encore 0×0 dans ce tick : l'action attend son affichage.
                requestAnimationFrame(() => action.run())
              },
            },
      )
  }, [allActionDescriptors, canvasHidden, revealCanvas])

  // Story 20.5 : dans une scène, les commandes d'« Actions ▾ » sont aussi dans la palette.
  usePublishPaletteCommands(
    GRAPH_ACTIONS_PALETTE_SOURCE,
    publishToPalette ? graphActionsToPaletteCommands(actionDescriptors) : NO_COMMANDS
  )

  const renderActionsMenuItems = useCallback(() => {
    return (
      <>
        {actionDescriptors.map((action) => (
          <button
            key={action.id}
            data-testid={action.testId}
            type="button"
            role="menuitem"
            onClick={() => {
              setShowActionsDropdown(false)
              action.run()
            }}
            disabled={!action.enabled}
            style={dropdownItemStyle(chrome, action.active ?? false, !action.enabled)}
            onMouseEnter={(e) => {
              if (action.enabled) e.currentTarget.style.backgroundColor = theme.state.hover.background
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = action.active
                ? theme.button.default.background
                : 'transparent'
            }}
            title={action.title}
            aria-label={action.ariaLabel}
          >
            {action.label}
          </button>
        ))}
      </>
    )
  }, [actionDescriptors, chrome, setShowActionsDropdown])

  const renderQualityMenuItems = useCallback(() => {
    return (
      <>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-quality-llm"
          onClick={() => openToolPanel('quality', setShowQualityLlmPanel)}
          disabled={!hasActiveDialogue}
          style={dropdownItemStyle(chrome, qualityActive, !hasActiveDialogue)}
          onMouseEnter={(e) => {
            if (hasActiveDialogue) e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = qualityActive
              ? theme.button.default.background
              : 'transparent'
          }}
        >
          Qualité LLM
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-ai-slop"
          onClick={() => openToolPanel('slop', setShowAiSlopPanel)}
          disabled={!hasActiveDialogue}
          style={dropdownItemStyle(chrome, slopActive, !hasActiveDialogue)}
          onMouseEnter={(e) => {
            if (hasActiveDialogue) e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = slopActive
              ? theme.button.default.background
              : 'transparent'
          }}
        >
          Anti-slop IA
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setShowValidationToolsDropdown(false)
            setShowContextDroppingPanel((v) => !v)
          }}
          disabled={!hasActiveDialogue}
          style={dropdownItemStyle(chrome, showContextDroppingPanel, !hasActiveDialogue)}
          onMouseEnter={(e) => {
            if (hasActiveDialogue) e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = showContextDroppingPanel
              ? theme.button.default.background
              : 'transparent'
          }}
        >
          Contexte tronqué
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setShowValidationToolsDropdown(false)
            handleToggleSchemaValidation()
          }}
          disabled={!hasActiveDialogue}
          style={dropdownItemStyle(chrome, showSchemaValidationPanel, !hasActiveDialogue)}
          onMouseEnter={(e) => {
            if (hasActiveDialogue) e.currentTarget.style.backgroundColor = theme.state.hover.background
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = showSchemaValidationPanel
              ? theme.button.default.background
              : 'transparent'
          }}
        >
          Validation schéma
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-dialogue-preview"
          onClick={() => {
            setShowValidationToolsDropdown(false)
            onToggleDialoguePreview?.()
          }}
          disabled={!hasActiveDialogue || !onToggleDialoguePreview}
          style={dropdownItemStyle(chrome, false, !hasActiveDialogue || !onToggleDialoguePreview)}
          title="Preview scénario — ouvre la vue Jouer de la scène (P)"
          onMouseEnter={(e) => {
            if (hasActiveDialogue && onToggleDialoguePreview) {
              e.currentTarget.style.backgroundColor = theme.state.hover.background
            }
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = 'transparent'
          }}
        >
          Preview scénario
        </button>
        {!isGuest && (
          <button
            type="button"
            role="menuitem"
            data-testid="btn-cost-breakdown"
            onClick={() => openToolPanel('cost', setShowCostBreakdown)}
            disabled={!hasActiveDialogue}
            style={dropdownItemStyle(chrome, costActive, !hasActiveDialogue)}
            title="Afficher le breakdown des coûts LLM pour ce dialogue"
            onMouseEnter={(e) => {
              if (hasActiveDialogue) e.currentTarget.style.backgroundColor = theme.state.hover.background
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = costActive
                ? theme.button.default.background
                : 'transparent'
            }}
          >
            Coûts
          </button>
        )}
      </>
    )
  }, [
    chrome,
    costActive,
    handleToggleSchemaValidation,
    hasActiveDialogue,
    isGuest,
    onToggleDialoguePreview,
    openToolPanel,
    qualityActive,
    setShowAiSlopPanel,
    setShowContextDroppingPanel,
    setShowCostBreakdown,
    setShowQualityLlmPanel,
    setShowValidationToolsDropdown,
    showContextDroppingPanel,
    showSchemaValidationPanel,
    slopActive,
  ])

  return { renderActionsMenuItems, renderQualityMenuItems }
}

/**
 * Items des menus Actions et Qualités de la toolbar graphe (Story 17.9).
 */
import { useCallback, useMemo } from 'react'
import type { ReactFlowInstance } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { manualNodePositionInView } from '../../utils/manualNodePlacement'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { graphToolbarChrome } from '../../theme/responsiveChrome'
import { usePublishPaletteCommands } from '../scene/palette/paletteCommands'
import { SCENE_VERSIONS_LABELS } from '../scene/versions/sceneVersionsLabels'
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import { enterTextCard } from './enterTextCard'

/**
 * Une commande d'« Actions ▾ » : une seule description rend le menu et se publie dans la palette
 * CTRL+K (story 20.25, lot C).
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
  testId?: string
  title?: string
  ariaLabel?: string
  run: () => void
}

export const GRAPH_ACTIONS_PALETTE_SOURCE = 'graph-actions'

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
  hasActiveDialogue: boolean
  /** Écriture possible (pas invité, dialogue chargé) : sinon « Nouveau nœud » et « Générer nœud » sont grisés. */
  canEditGraph: boolean
  /**
   * Canvas masqué (vue Script ou Jouer) : pas d'export PNG/SVG, qui photographie le canvas ;
   * les autres commandes s'ouvrent dans le graphe, qu'on montre d'abord (`revealCanvas`).
   */
  canvasHidden: boolean
  revealCanvas: () => void
  onOpenPlayView: () => void
  hasNodes: boolean
  selectedNodeId: string | null
  reactFlowInstance: ReactFlowInstance | null
  setShowActionsDropdown: (next: boolean | ((v: boolean) => boolean)) => void
  setShowJumpToNodeModal: (next: boolean | ((v: boolean) => boolean)) => void
  handleOpenExportDialog: () => void
  handleExportUnity: () => void | Promise<void>
  handlePreviewExport: () => void | Promise<void>
  setShowFiltersPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowFlowSimulationPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowGameSystemsIntegrationPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowContextRulesModal: (next: boolean | ((v: boolean) => boolean)) => void
  /**
   * Fenêtre « Renommer une mécanique… » (story 20.19 lot B) ; absente (invité, lecture seule,
   * téléphone), l'entrée n'est pas proposée.
   */
  onRenameMechanic?: () => void
  /** Tiroir « Versions de la scène » (story 10.5) ; absent au téléphone. */
  onSceneVersions?: () => void
  setShowValidationToolsDropdown: (next: boolean | ((v: boolean) => boolean)) => void
  setShowQualityLlmPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowAiSlopPanel: (next: boolean | ((v: boolean) => boolean)) => void
  setShowContextDroppingPanel: (next: boolean | ((v: boolean) => boolean)) => void
  handleToggleSchemaValidation: () => void
  setShowCostBreakdown: (next: boolean | ((v: boolean) => boolean)) => void
  // Encore passés par `GraphEditorHeader`, plus lus : l'entrée d'un outil ouvert n'a pas de marque. À retirer avec lui.
  showFlowSimulationPanel: boolean
  showGameSystemsIntegrationPanel: boolean
  showContextRulesModal: boolean
  showQualityLlmPanel: boolean
  showAiSlopPanel: boolean
  showContextDroppingPanel: boolean
  showSchemaValidationPanel: boolean
  showCostBreakdown: boolean
}

const DROPDOWN_ITEM_SIZE = {
  padding: graphToolbarChrome.dropdownItemPadding,
  fontSize: `${graphToolbarChrome.dropdownItemFontSizeRem}rem`,
} as const

/** Callbacks menu Actions + Qualités pour GraphActionsDropdown. */
export function useGraphToolbarMenuItems(params: GraphToolbarMenuItemsParams) {
  const {
    hasActiveDialogue,
    canEditGraph,
    canvasHidden,
    revealCanvas,
    onRenameMechanic,
    onSceneVersions,
    onOpenPlayView,
    hasNodes,
    selectedNodeId,
    reactFlowInstance,
    setShowActionsDropdown,
    setShowJumpToNodeModal,
    handleOpenExportDialog,
    handleExportUnity,
    handlePreviewExport,
    setShowFiltersPanel,
    setShowFlowSimulationPanel,
    setShowGameSystemsIntegrationPanel,
    setShowContextRulesModal,
    setShowValidationToolsDropdown,
    setShowQualityLlmPanel,
    setShowAiSlopPanel,
    setShowContextDroppingPanel,
    handleToggleSchemaValidation,
    setShowCostBreakdown,
  } = params

  const isGuest = useAuthStore(selectIsGuest)
  const toggleToolPanel = useCallback(
    (setFloatingOpen: (next: (v: boolean) => boolean) => void) => {
      setShowValidationToolsDropdown(false)
      setFloatingOpen((v) => !v)
    },
    [setShowValidationToolsDropdown]
  )

  const allActionDescriptors = useMemo<GraphActionDescriptor[]>(
    () => [
      {
        id: 'new-node',
        label: 'Nouveau nœud',
        testId: 'btn-new-manual-node',
        enabled: canEditGraph,
        run: () => {
          const { nodes, createEmptyNode, addNode } = useGraphStore.getState()
          const count = nodes.filter((n) => n.type === 'dialogueNode').length
          const position = manualNodePositionInView(
            reactFlowInstance,
            useGraphViewStore.getState().canvasElement,
            count
          )
          const node = createEmptyNode(position)
          addNode(node)
          enterTextCard(node.id, true)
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
        enabled: hasNodes,
        run: () => void handleExportUnity(),
      },
      {
        id: 'preview-export',
        label: 'Prévisualiser export',
        testId: 'btn-preview-export',
        title: "Prévisualiser l'export Unity avant téléchargement",
        ariaLabel: 'Prévisualiser export',
        enabled: hasNodes,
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
        run: () => setShowFlowSimulationPanel((v) => !v),
      },
      {
        id: 'game-systems',
        label: 'Systèmes de jeu',
        testId: 'btn-game-systems-integration-panel',
        title: 'Afficher les systèmes de jeu utilisables dans les dialogues (FR94)',
        enabled: hasActiveDialogue,
        run: () => setShowGameSystemsIntegrationPanel((v) => !v),
      },
      {
        id: 'context-rules',
        label: 'Règles de contexte',
        testId: 'btn-context-rules',
        title: 'Règles de sélection du contexte GDD (fenêtre)',
        // L'éditeur écrit les règles : jamais pour l'invité (lecture seule).
        enabled: canEditGraph,
        run: () => setShowContextRulesModal(true),
      },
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
      canEditGraph,
      handleExportUnity,
      handlePreviewExport,
      handleOpenExportDialog,
      hasActiveDialogue,
      hasNodes,
      reactFlowInstance,
      selectedNodeId,
      setShowFiltersPanel,
      setShowFlowSimulationPanel,
      setShowContextRulesModal,
      setShowGameSystemsIntegrationPanel,
      setShowJumpToNodeModal,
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
        action.id === 'scene-versions'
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

  usePublishPaletteCommands(
    GRAPH_ACTIONS_PALETTE_SOURCE,
    graphActionsToPaletteCommands(actionDescriptors)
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
            className="dg-menu-item"
            style={DROPDOWN_ITEM_SIZE}
            title={action.title}
            aria-label={action.ariaLabel}
          >
            {action.label}
          </button>
        ))}
      </>
    )
  }, [actionDescriptors, setShowActionsDropdown])

  const renderQualityMenuItems = useCallback(() => {
    return (
      <>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-quality-llm"
          onClick={() => toggleToolPanel(setShowQualityLlmPanel)}
          disabled={!hasActiveDialogue}
          className="dg-menu-item"
          style={DROPDOWN_ITEM_SIZE}
        >
          Qualité LLM
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-ai-slop"
          onClick={() => toggleToolPanel(setShowAiSlopPanel)}
          disabled={!hasActiveDialogue}
          className="dg-menu-item"
          style={DROPDOWN_ITEM_SIZE}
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
          className="dg-menu-item"
          style={DROPDOWN_ITEM_SIZE}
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
          className="dg-menu-item"
          style={DROPDOWN_ITEM_SIZE}
        >
          Validation schéma
        </button>
        <button
          type="button"
          role="menuitem"
          data-testid="btn-dialogue-preview"
          onClick={() => {
            setShowValidationToolsDropdown(false)
            onOpenPlayView()
          }}
          disabled={!hasActiveDialogue}
          className="dg-menu-item"
          style={DROPDOWN_ITEM_SIZE}
          title="Preview scénario — ouvre la vue Jouer de la scène (P)"
        >
          Preview scénario
        </button>
        {!isGuest && (
          <button
            type="button"
            role="menuitem"
            data-testid="btn-cost-breakdown"
            onClick={() => toggleToolPanel(setShowCostBreakdown)}
            disabled={!hasActiveDialogue}
            className="dg-menu-item"
            style={DROPDOWN_ITEM_SIZE}
            title="Afficher le breakdown des coûts LLM pour ce dialogue"
          >
            Coûts
          </button>
        )}
      </>
    )
  }, [
    handleToggleSchemaValidation,
    hasActiveDialogue,
    isGuest,
    onOpenPlayView,
    toggleToolPanel,
    setShowAiSlopPanel,
    setShowContextDroppingPanel,
    setShowCostBreakdown,
    setShowQualityLlmPanel,
    setShowValidationToolsDropdown,
  ])

  return { renderActionsMenuItems, renderQualityMenuItems }
}

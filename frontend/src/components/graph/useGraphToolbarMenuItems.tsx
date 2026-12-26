/**
 * Entrées d'« Actions ▾ » et de « Qualités ▾ » (Story 17.9). Une commande s'ajoute à `sceneActions`
 * ou à `qualityTools` ; celles d'Actions ▾ se publient aussi dans la palette CTRL+K (story 20.25).
 */
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import { manualNodePositionInView } from '../../utils/manualNodePlacement'
import { usePublishPaletteCommands } from '../scene/palette/paletteCommands'
import { SCENE_VERSIONS_LABELS } from '../scene/versions/sceneVersionsLabels'
import { GraphMenuItems, type GraphMenuItem } from './GraphMenuItems'
import { enterTextCard } from './enterTextCard'

/** Une commande d'« Actions ▾ », du menu et de la palette ; indisponible, elle est absente de la palette. */
interface SceneAction extends GraphMenuItem {
  /** Libellé de la palette, s'il diffère (board `Palette`). */
  paletteLabel?: string
  /** Clé de `generalShortcuts.ts`. */
  shortcut?: string
  /**
   * Canvas masqué (vue Script ou Jouer) : `stay` agit sans quitter la vue, `omit` photographie le
   * canvas et n'est pas proposée ; sans mention, la commande montre d'abord le graphe.
   */
  whenCanvasHidden?: 'stay' | 'omit'
}

export const GRAPH_ACTIONS_PALETTE_SOURCE = 'graph-actions'

export interface GraphToolbarMenuItemsParams
  extends Pick<
    UseGraphToolbarReturn,
    | 'reactFlowInstance'
    | 'setShowActionsDropdown'
    | 'setShowJumpToNodeModal'
    | 'handleOpenExportDialog'
    | 'handleExportUnity'
    | 'handlePreviewExport'
    | 'setShowFiltersPanel'
    | 'setShowFlowSimulationPanel'
    | 'setShowGameSystemsIntegrationPanel'
    | 'setShowContextRulesModal'
    | 'setShowValidationToolsDropdown'
    | 'setShowQualityLlmPanel'
    | 'setShowAiSlopPanel'
    | 'setShowContextDroppingPanel'
    | 'handleToggleSchemaValidation'
    | 'setShowCostBreakdown'
  > {
  hasActiveDialogue: boolean
  /** Écriture possible (pas invité, dialogue chargé, pas au téléphone). */
  canEditGraph: boolean
  canvasHidden: boolean
  /** Montre la vue Graphe. */
  revealCanvas: () => void
  onOpenPlayView: () => void
  hasNodes: boolean
  selectedNodeId: string | null
  /**
   * Fenêtre « Renommer une mécanique… » (story 20.19 lot B) ; absente (invité, lecture seule,
   * téléphone), l'entrée n'est pas proposée.
   */
  onRenameMechanic?: () => void
  /** Tiroir « Versions de la scène » (story 10.5) ; absent au téléphone. */
  onSceneVersions?: () => void
}

export function useGraphToolbarMenuItems(params: GraphToolbarMenuItemsParams) {
  const isGuest = useAuthStore(selectIsGuest)
  const actions = params.canvasHidden
    ? withCanvasHidden(sceneActions(params), params.revealCanvas)
    : sceneActions(params)

  usePublishPaletteCommands(GRAPH_ACTIONS_PALETTE_SOURCE, paletteCommands(actions))

  return {
    renderActionsMenuItems: () => (
      <GraphMenuItems items={actions} closeMenu={() => params.setShowActionsDropdown(false)} />
    ),
    renderQualityMenuItems: () => (
      <GraphMenuItems
        items={qualityTools(params, isGuest)}
        closeMenu={() => params.setShowValidationToolsDropdown(false)}
      />
    ),
  }
}

function paletteCommands(actions: readonly SceneAction[]): PaletteCommand[] {
  return actions
    .filter((action) => action.enabled)
    .map((action) => ({
      id: `graph.${action.id}`,
      label: action.paletteLabel ?? action.label,
      shortcut: action.shortcut,
      run: action.run,
    }))
}

function withCanvasHidden(actions: readonly SceneAction[], revealCanvas: () => void): SceneAction[] {
  return actions
    .filter((action) => action.whenCanvasHidden !== 'omit')
    .map((action) =>
      action.whenCanvasHidden === 'stay'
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
}

function addManualNode(reactFlowInstance: GraphToolbarMenuItemsParams['reactFlowInstance']): void {
  const { nodes, createEmptyNode, addNode } = useGraphStore.getState()
  const position = manualNodePositionInView(
    reactFlowInstance,
    useGraphViewStore.getState().canvasElement,
    nodes.filter((n) => n.type === 'dialogueNode').length,
  )
  const node = createEmptyNode(position)
  addNode(node)
  enterTextCard(node.id, true)
}

function sceneActions(p: GraphToolbarMenuItemsParams): SceneAction[] {
  const actions: SceneAction[] = [
    {
      id: 'new-node',
      label: 'Nouveau nœud',
      testId: 'btn-new-manual-node',
      enabled: p.canEditGraph,
      run: () => addManualNode(p.reactFlowInstance),
    },
    {
      id: 'generate-node',
      label: 'Générer nœud',
      enabled: p.canEditGraph && Boolean(p.selectedNodeId),
      run: () => {
        if (p.selectedNodeId) useGraphViewStore.getState().requestWriteSlot(p.selectedNodeId)
      },
    },
    {
      id: 'jump-to-node',
      label: 'Aller à un nœud (Ctrl+J)',
      paletteLabel: 'Aller à une réplique',
      shortcut: GRAPH_SHORTCUT_KEYS.jumpToNode,
      enabled: true,
      run: () => p.setShowJumpToNodeModal(true),
    },
    {
      id: 'export-image',
      label: 'Exporter en image (PNG/SVG)',
      title: 'Exporter le graphe en image (PNG ou SVG)',
      enabled: Boolean(p.reactFlowInstance),
      whenCanvasHidden: 'omit',
      run: p.handleOpenExportDialog,
    },
    {
      id: 'export-unity',
      label: 'Export Unity',
      testId: 'btn-export-unity',
      title: 'Exporter le dialogue au format Unity JSON',
      ariaLabel: 'Export Unity',
      enabled: p.hasNodes,
      whenCanvasHidden: 'stay',
      run: () => void p.handleExportUnity(),
    },
    {
      id: 'preview-export',
      label: 'Prévisualiser export',
      testId: 'btn-preview-export',
      title: "Prévisualiser l'export Unity avant téléchargement",
      ariaLabel: 'Prévisualiser export',
      enabled: p.hasNodes,
      run: () => void p.handlePreviewExport(),
    },
    {
      id: 'filters',
      label: 'Filtres',
      testId: 'btn-filters-panel',
      enabled: p.hasActiveDialogue,
      run: () => p.setShowFiltersPanel((v) => !v),
    },
    {
      id: 'flow-simulation',
      label: 'Simulation flow',
      enabled: p.hasActiveDialogue,
      run: () => p.setShowFlowSimulationPanel((v) => !v),
    },
    {
      id: 'game-systems',
      label: 'Systèmes de jeu',
      testId: 'btn-game-systems-integration-panel',
      title: 'Afficher les systèmes de jeu utilisables dans les dialogues (FR94)',
      enabled: p.hasActiveDialogue,
      run: () => p.setShowGameSystemsIntegrationPanel((v) => !v),
    },
    {
      id: 'context-rules',
      label: 'Règles de contexte',
      testId: 'btn-context-rules',
      title: 'Règles de sélection du contexte GDD (fenêtre)',
      // L'éditeur écrit les règles : jamais pour l'invité (lecture seule).
      enabled: p.canEditGraph,
      whenCanvasHidden: 'stay',
      run: () => p.setShowContextRulesModal(true),
    },
  ]
  if (p.onRenameMechanic) {
    actions.push({
      id: 'rename-mechanic',
      label: 'Renommer une mécanique…',
      testId: 'btn-rename-mechanic',
      title: 'Renommer un trait, une compétence ou un flag, dans cette scène ou dans toutes',
      enabled: p.canEditGraph && p.hasActiveDialogue,
      whenCanvasHidden: 'stay',
      run: p.onRenameMechanic,
    })
  }
  if (p.onSceneVersions) {
    actions.push({
      id: 'scene-versions',
      label: SCENE_VERSIONS_LABELS.title,
      testId: 'btn-scene-versions',
      title: 'Relire, nommer ou restaurer un état précédent de la scène entière',
      enabled: p.hasActiveDialogue,
      whenCanvasHidden: 'stay',
      run: p.onSceneVersions,
    })
  }
  return actions
}

function qualityTools(p: GraphToolbarMenuItemsParams, isGuest: boolean): GraphMenuItem[] {
  const enabled = p.hasActiveDialogue
  const tools: GraphMenuItem[] = [
    {
      id: 'quality-llm',
      label: 'Qualité LLM',
      testId: 'btn-quality-llm',
      enabled,
      run: () => p.setShowQualityLlmPanel((v) => !v),
    },
    {
      id: 'ai-slop',
      label: 'Anti-slop IA',
      testId: 'btn-ai-slop',
      enabled,
      run: () => p.setShowAiSlopPanel((v) => !v),
    },
    {
      id: 'context-dropping',
      label: 'Contexte tronqué',
      enabled,
      run: () => p.setShowContextDroppingPanel((v) => !v),
    },
    { id: 'schema', label: 'Validation schéma', enabled, run: p.handleToggleSchemaValidation },
    {
      id: 'play',
      label: 'Preview scénario',
      testId: 'btn-dialogue-preview',
      title: 'Preview scénario — ouvre la vue Jouer de la scène (P)',
      enabled,
      run: p.onOpenPlayView,
    },
  ]
  if (!isGuest) {
    tools.push({
      id: 'costs',
      label: 'Coûts',
      testId: 'btn-cost-breakdown',
      title: 'Afficher le breakdown des coûts LLM pour ce dialogue',
      enabled,
      run: () => p.setShowCostBreakdown((v) => !v),
    })
  }
  return tools
}

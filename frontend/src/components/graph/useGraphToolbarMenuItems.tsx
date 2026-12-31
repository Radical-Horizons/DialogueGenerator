/**
 * Entrées d'« Actions ▾ » et de « Qualités ▾ » (Story 17.9). Une commande s'ajoute à `sceneActions`
 * ou à `qualityTools` ; celles d'Actions ▾ se publient aussi dans la palette CTRL+K (story 20.25).
 * Invité : les deux menus lui sont fermés, la palette ne lui propose que « Aller à une réplique ».
 */
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import {
  EMPTY_SCENE_REASON,
  NO_SCENE_REASON,
  PHONE_REASON,
  PHONE_WRITE_REASON,
  SELECT_LINE_REASON,
} from '../../utils/inactiveReasons'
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
  /** Pourquoi le graphe ne s'écrit pas : aucune scène, chargement ; `null` : il s'écrit. */
  sceneBlocked: string | null
  /** Raison d'une scène en lecture seule ; les commandes de lecture restent actives. */
  readOnlyReason: string | null
  /** Scène d'exemple : ce que le serveur refuse sur elle seule (exports, évaluation payante). */
  sampleReason: string | null
  phone: boolean
  canvasHidden: boolean
  /** Montre la vue Graphe. */
  revealCanvas: () => void
  onOpenPlayView: () => void
  hasNodes: boolean
  selectedNodeId: string | null
  /**
   * Fenêtre « Renommer une mécanique… » (story 20.19 lot B) ; absente (lecture seule, téléphone),
   * l'entrée n'est pas proposée.
   */
  onRenameMechanic?: () => void
  /** Tiroir « Versions de la scène » (story 10.5) ; absent au téléphone. */
  onSceneVersions?: () => void
  /** Outils que la barre de vue n'a pas la place de montrer : ils finissent le menu Actions ▾. */
  foldQuality: boolean
  /** Ouvre ou ferme la recherche ; absent quand la barre a son bouton. */
  foldedSearch?: () => void
}

export function useGraphToolbarMenuItems(params: GraphToolbarMenuItemsParams) {
  const isGuest = useAuthStore(selectIsGuest)
  const offered = isGuest ? sceneActions(params).filter(({ id }) => id === 'jump-to-node') : sceneActions(params)
  const actions = params.canvasHidden ? withCanvasHidden(offered, params.revealCanvas) : offered

  usePublishPaletteCommands(GRAPH_ACTIONS_PALETTE_SOURCE, paletteCommands(actions))

  return {
    renderActionsMenuItems: () => (
      <GraphMenuItems
        items={[...actions, ...foldedTools(params)]}
        closeMenu={() => params.setShowActionsDropdown(false)}
      />
    ),
    renderQualityMenuItems: () => (
      <GraphMenuItems
        items={qualityTools(params)}
        closeMenu={() => params.setShowValidationToolsDropdown(false)}
      />
    ),
  }
}

function foldedTools(p: GraphToolbarMenuItemsParams): GraphMenuItem[] {
  const search: GraphMenuItem[] = p.foldedSearch
    ? [{ id: 'search', label: 'Rechercher', testId: 'btn-search-graph', disabledReason: p.hasActiveDialogue ? null : NO_SCENE_REASON, run: p.foldedSearch }]
    : []
  return p.foldQuality ? [...search, ...qualityTools(p)] : search
}

function paletteCommands(actions: readonly SceneAction[]): PaletteCommand[] {
  return actions
    .filter((action) => action.disabledReason === null)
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
  const noScene = p.hasActiveDialogue ? null : NO_SCENE_REASON
  const writeBlocked = p.sceneBlocked ?? p.readOnlyReason ?? (p.phone ? PHONE_WRITE_REASON : null)
  const nothingToExport = noScene ?? p.sampleReason ?? (p.hasNodes ? null : EMPTY_SCENE_REASON)
  const actions: SceneAction[] = [
    {
      id: 'new-node',
      label: 'Nouvelle réplique',
      testId: 'btn-new-manual-node',
      disabledReason: writeBlocked,
      run: () => addManualNode(p.reactFlowInstance),
    },
    {
      id: 'generate-node',
      label: 'Générer une réplique',
      disabledReason: writeBlocked ?? (p.selectedNodeId ? null : SELECT_LINE_REASON),
      run: () => {
        if (p.selectedNodeId) useGraphViewStore.getState().requestWriteSlot(p.selectedNodeId)
      },
    },
    {
      id: 'jump-to-node',
      label: 'Aller à une réplique (CTRL+J)',
      paletteLabel: 'Aller à une réplique',
      shortcut: GRAPH_SHORTCUT_KEYS.jumpToNode,
      disabledReason: null,
      run: () => p.setShowJumpToNodeModal(true),
    },
    {
      id: 'export-image',
      label: 'Exporter en image (PNG/SVG)',
      title: 'Exporter le graphe en image (PNG ou SVG)',
      disabledReason: p.reactFlowInstance ? null : "Le graphe n'est pas encore affiché.",
      whenCanvasHidden: 'omit',
      run: p.handleOpenExportDialog,
    },
    {
      id: 'export-unity',
      label: 'Export Unity',
      testId: 'btn-export-unity',
      title: 'Exporter la scène au format Unity (JSON)',
      ariaLabel: 'Export Unity',
      disabledReason: nothingToExport,
      whenCanvasHidden: 'stay',
      run: () => void p.handleExportUnity(),
    },
    {
      id: 'preview-export',
      label: "Aperçu de l'export",
      testId: 'btn-preview-export',
      title: "Voir le fichier Unity avant de le télécharger",
      ariaLabel: "Aperçu de l'export",
      disabledReason: nothingToExport,
      run: () => void p.handlePreviewExport(),
    },
    {
      id: 'filters',
      label: 'Filtres',
      testId: 'btn-filters-panel',
      disabledReason: noScene,
      run: () => p.setShowFiltersPanel((v) => !v),
    },
    {
      id: 'flow-simulation',
      label: 'Vérifier les chemins',
      disabledReason: noScene,
      run: () => p.setShowFlowSimulationPanel((v) => !v),
    },
    {
      id: 'game-systems',
      label: 'Systèmes de jeu',
      testId: 'btn-game-systems-integration-panel',
      title: 'Afficher les systèmes de jeu utilisables dans la scène',
      disabledReason: noScene,
      run: () => p.setShowGameSystemsIntegrationPanel((v) => !v),
    },
    {
      id: 'context-rules',
      label: 'Règles de contexte',
      testId: 'btn-context-rules',
      title: 'Règles de sélection des fiches du GDD',
      disabledReason: p.sceneBlocked ?? (p.phone ? PHONE_REASON : null),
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
      disabledReason: p.sceneBlocked,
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
      disabledReason: noScene,
      whenCanvasHidden: 'stay',
      run: p.onSceneVersions,
    })
  }
  return actions
}

function qualityTools(p: GraphToolbarMenuItemsParams): GraphMenuItem[] {
  const disabledReason = p.hasActiveDialogue ? (p.phone ? PHONE_REASON : null) : NO_SCENE_REASON
  return [
    {
      id: 'quality-llm',
      label: 'Note de qualité',
      testId: 'btn-quality-llm',
      disabledReason: disabledReason ?? p.sampleReason,
      run: () => p.setShowQualityLlmPanel((v) => !v),
    },
    {
      id: 'ai-slop',
      label: "Tics d'écriture IA",
      testId: 'btn-ai-slop',
      disabledReason,
      run: () => p.setShowAiSlopPanel((v) => !v),
    },
    {
      id: 'context-dropping',
      label: 'Fiches non utilisées',
      disabledReason,
      run: () => p.setShowContextDroppingPanel((v) => !v),
    },
    { id: 'schema', label: "Vérifier l'export Unity", disabledReason: disabledReason ?? p.sampleReason, run: p.handleToggleSchemaValidation },
    {
      id: 'play',
      label: 'Jouer',
      testId: 'btn-dialogue-preview',
      title: 'Ouvrir la vue Jouer de la scène (P)',
      disabledReason,
      run: p.onOpenPlayView,
    },
    {
      id: 'costs',
      label: 'Coût de chaque réplique générée',
      testId: 'btn-cost-breakdown',
      title: 'Voir le coût des appels au modèle, réplique par réplique',
      disabledReason,
      run: () => p.setShowCostBreakdown((v) => !v),
    },
  ]
}

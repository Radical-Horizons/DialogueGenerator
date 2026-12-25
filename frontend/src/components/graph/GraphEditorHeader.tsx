/**
 * Barre du graphe d'une scène : outils, gestes de la sélection multiple et badge santé. ↶ ↷,
 * Actions ▾ et la lentille se rendent dans la barre de vue de l'enveloppe, par un portail.
 */
import { useCallback } from 'react'
import { createPortal } from 'react-dom'
import { theme } from '../../theme'
import { redesignHairline } from '../../theme/redesignTokens'
import { useGraphStore } from '../../store/graphStore'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { BatchOperationsMenu } from './BatchOperationsMenu'
import { GraphHealthBadge } from './GraphHealthBadge'
import { GraphToolbarToolsRow } from './GraphToolbarToolsRow'
import { GraphToolbarUndoRedoButtons } from './GraphToolbarUndoRedoButtons'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import { SceneLensToggle } from './SceneLensToggle'
import { useScenePhone } from '../scene/shell/useSceneBinderLayout'
import { useGraphToolbarMenuItems } from './useGraphToolbarMenuItems'
import { useRenameMechanicStore } from '../../store/renameMechanicStore'
import { useDrawerStore } from '../../store/drawerStore'

export interface GraphEditorHeaderProps {
  toolbar: UseGraphToolbarReturn
  hasActiveDialogue: boolean
  onBatchTagApply: (tag: string) => void
  handleBatchValidateSelection: () => void
  handleBatchGenerateSelection: () => void
  isBatchGenerating: boolean
  handleBatchDeleteSelection: () => void
  canEditGraph: boolean
  /** Ouverture du menu Actions (export), même en lecture seule invité. */
  canOpenGraphActions: boolean
  /** « Jouer » de la barre et « Preview scénario » de Qualités ▾. */
  onOpenPlayView: () => void
  /** Emplacement de la barre de vue ; `null` tant que l'enveloppe ne l'a pas monté. */
  viewBarSlot: HTMLElement | null
  canvasHidden: boolean
  /** Montre la vue Graphe, où s'ouvrent les commandes d'Actions ▾. */
  revealCanvas: () => void
}

export function GraphEditorHeader({
  toolbar,
  hasActiveDialogue,
  onBatchTagApply,
  handleBatchValidateSelection,
  handleBatchGenerateSelection,
  isBatchGenerating,
  handleBatchDeleteSelection,
  canEditGraph,
  canOpenGraphActions,
  onOpenPlayView,
  viewBarSlot,
  canvasHidden,
  revealCanvas,
}: GraphEditorHeaderProps) {
  const phone = useScenePhone()
  // Au téléphone, le graphe se lit (story 20.18 lot A, README § 12). Créer, générer, disposer
  // et les gestes de sélection multiple s'y coupent, depuis toute vue : ils mèneraient au graphe en
  // lecture. Le Script écrit par ses propres gestes (emplacements, « + Réponse »).
  const graphWritable = canEditGraph && !phone
  const {
    nodes,
    edges,
    selectedNodeId,
    selectedNodeIds,
    validationErrors: graphValidationErrors,
    intentionalCycles,
    createEmptyNode,
    addNode,
    setHighlightedNodes,
  } = useGraphStore()
  const canUndoNow = useGraphStore((s) => s.undoStack.length > 0)
  const canRedoNow = useGraphStore((s) => s.redoStack.length > 0)

  const {
    showAutoLayoutDropdown,
    setShowAutoLayoutDropdown,
    showActionsDropdown,
    setShowActionsDropdown,
    showValidationToolsDropdown,
    setShowValidationToolsDropdown,
    showValidationPanel,
    setShowValidationPanel,
    showQualityLlmPanel,
    setShowQualityLlmPanel,
    showAiSlopPanel,
    setShowAiSlopPanel,
    showContextDroppingPanel,
    setShowContextDroppingPanel,
    showFlowSimulationPanel,
    setShowFlowSimulationPanel,
    showGameSystemsIntegrationPanel,
    setShowGameSystemsIntegrationPanel,
    showContextRulesModal,
    setShowContextRulesModal,
    showSchemaValidationPanel,
    handleToggleSchemaValidation,
    showCostBreakdown,
    setShowCostBreakdown,
    showShortcutsTooltip,
    setShowShortcutsTooltip,
    showSearchBar,
    setShowSearchBar,
    setShowJumpToNodeModal,
    setShowFiltersPanel,
    layoutDirection,
    layoutSpacingMode,
    setLayoutSpacingMode,
    autoLayoutDropdownRef,
    actionsDropdownRef,
    actionsDropdownBtnRef,
    validationToolsDropdownRef,
    reactFlowInstance,
    handleAutoLayout,
    handleOpenExportDialog,
    handleExportUnity,
    handlePreviewExport,
    undo,
    redo,
  } = toolbar

  const renameAllowed = useRenameMechanicStore((state) => state.allowed)
  const openRenameMechanic = useRenameMechanicStore((state) => state.openRename)
  const openRename = useCallback(() => openRenameMechanic(), [openRenameMechanic])
  const versionsAllowed = useDrawerStore((state) => state.allowed.versions)
  const openDrawer = useDrawerStore((state) => state.openDrawer)
  const openSceneVersions = useCallback(() => openDrawer({ kind: 'versions', nodeId: null }), [openDrawer])

  const { renderActionsMenuItems, renderQualityMenuItems } = useGraphToolbarMenuItems({
    hasActiveDialogue,
    canEditGraph: graphWritable,
    canvasHidden,
    revealCanvas,
    onRenameMechanic: renameAllowed && graphWritable ? openRename : undefined,
    onSceneVersions: versionsAllowed ? openSceneVersions : undefined,
    onOpenPlayView,
    nodes,
    selectedNodeId,
    createEmptyNode,
    addNode,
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
    showContextRulesModal,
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
  })

  return (
    <div
      data-testid="graph-editor-toolbar"
      style={{
        flexShrink: 0,
        width: '100%',
        minWidth: 0,
        minHeight: 46,
        padding: '0 18px',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        borderBottom: `1px solid ${redesignHairline.standard}`,
        backgroundColor: theme.background.panelHeader,
      }}
    >
      <BatchOperationsMenu
        selectedNodeIds={selectedNodeIds}
        canEditGraph={graphWritable}
        onBatchDeleteClick={handleBatchDeleteSelection}
        onBatchTagApply={onBatchTagApply}
        onBatchValidateClick={handleBatchValidateSelection}
        onBatchGenerateClick={handleBatchGenerateSelection}
        isBatchGenerating={isBatchGenerating}
      />
      <GraphToolbarToolsRow
        canEditGraph={graphWritable}
        hasActiveDialogue={hasActiveDialogue}
        showSearchBar={showSearchBar}
        setShowSearchBar={setShowSearchBar}
        setHighlightedNodes={setHighlightedNodes}
        showAutoLayoutDropdown={showAutoLayoutDropdown}
        setShowAutoLayoutDropdown={setShowAutoLayoutDropdown}
        autoLayoutDropdownRef={autoLayoutDropdownRef}
        layoutDirection={layoutDirection}
        layoutSpacingMode={layoutSpacingMode}
        setLayoutSpacingMode={setLayoutSpacingMode}
        handleAutoLayout={handleAutoLayout}
        showValidationToolsDropdown={showValidationToolsDropdown}
        setShowValidationToolsDropdown={setShowValidationToolsDropdown}
        validationToolsDropdownRef={validationToolsDropdownRef}
        renderQualityMenuItems={renderQualityMenuItems}
        showShortcutsTooltip={showShortcutsTooltip}
        setShowShortcutsTooltip={setShowShortcutsTooltip}
        selectedNodeId={selectedNodeId}
        onOpenPlayView={onOpenPlayView}
      />
      <div aria-hidden style={{ flex: 1, minWidth: 0 }} />
      <GraphHealthBadge
        nodes={nodes}
        edges={edges}
        graphValidationErrors={graphValidationErrors}
        intentionalCycles={intentionalCycles}
        showValidationPanel={showValidationPanel}
        setShowValidationPanel={setShowValidationPanel}
      />
      {viewBarSlot &&
        createPortal(
          <>
            {canEditGraph && (
              <GraphToolbarUndoRedoButtons
                canUndoNow={canUndoNow}
                canRedoNow={canRedoNow}
                undo={undo}
                redo={redo}
              />
            )}
            <GraphActionsDropdown
              enabled={canOpenGraphActions}
              actionsDropdownRef={actionsDropdownRef}
              actionsDropdownBtnRef={actionsDropdownBtnRef}
              showActionsDropdown={showActionsDropdown}
              setShowActionsDropdown={setShowActionsDropdown}
              renderMenuItems={renderActionsMenuItems}
              fixedMenu
            />
            {/* Vue Graphe seulement : la vue Script garde ↶ ↷ et Actions ▾, pas de lentille. Au
                téléphone, le graphe se lit sans lentille (story 20.18 lot A). */}
            {!canvasHidden && !phone && <SceneLensToggle />}
          </>,
          viewBarSlot,
        )}
    </div>
  )
}

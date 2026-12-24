/**
 * En-tête de l'éditeur de graphe : barre d'outils complète.
 * JSX presentation extrait en sous-composants (Story 17.9) ; layout narrow/confort via hook 17.10.
 */
import { useCallback, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useGraphStore } from '../../store/graphStore'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { buildGraphToolbarRootStyle, useGraphToolbarLayoutMode } from '../../hooks/useGraphToolbarLayoutMode'
import { GraphSearchBar } from './GraphSearchBar'
import { GraphToolbarTitleBlock } from './GraphToolbarTitleBlock'
import { GraphToolbarStatusRow } from './GraphToolbarStatusRow'
import { GraphToolbarToolsGroup, GraphToolbarToolsRow } from './GraphToolbarToolsRow'
import { GraphToolbarUndoRedoButtons } from './GraphToolbarUndoRedoButtons'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import { OpenInSceneLink, ScenesHomeLink } from './OpenInSceneLink'
import { SceneLensToggle } from './SceneLensToggle'
import { useScenePhone } from '../scene/shell/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../scene/shell/binderStyles'
import { useGraphToolbarMenuItems } from './useGraphToolbarMenuItems'
import { useRenameMechanicStore } from '../../store/renameMechanicStore'
import { useVersionsDrawerStore } from '../../store/versionsDrawerStore'

interface GraphEditorHeaderProps {
  toolbar: UseGraphToolbarReturn
  hasActiveDialogue: boolean
  activeDialogueFilename: string | null
  onBatchTagApply: (tag: string) => void
  handleBatchValidateSelection: () => void
  handleBatchGenerateSelection?: () => void
  isBatchGenerating?: boolean
  handleBatchDeleteSelection: () => void
  canEditGraph: boolean
  /** Ouverture menu Actions (export) même en lecture seule invité. */
  canOpenGraphActions?: boolean
  /** Bureau : les outils du menu Qualités s'ouvrent dans l'inspecteur. */
  inspectorAvailable?: boolean
  /** « Jouer » de la barre : ouvre la vue Jouer de la scène (story 20.24, lot C). */
  onToggleScenarioPlaythrough?: () => void
  /** « Preview scénario » de Qualités ▾ : même destination. */
  onToggleDialoguePreview?: () => void
  /** Slot titre narrow — sélecteur dialogue (Story 17.7). */
  headerSelector?: ReactNode
  /**
   * Vue Graphe d'une scène (story 20.5) : sans titre, retour ni état d'enregistrement ;
   * ↶ ↷ et Actions ▾ partent dans la barre de vue de l'enveloppe, par ce portail.
   */
  scene?: { viewBarSlot: HTMLElement | null; canvasHidden?: boolean; revealCanvas?: () => void }
}

export function GraphEditorHeader({
  toolbar,
  hasActiveDialogue,
  activeDialogueFilename,
  onBatchTagApply,
  handleBatchValidateSelection,
  handleBatchGenerateSelection,
  isBatchGenerating,
  handleBatchDeleteSelection,
  canEditGraph,
  canOpenGraphActions,
  inspectorAvailable = false,
  onToggleDialoguePreview,
  onToggleScenarioPlaythrough,
  headerSelector,
  scene,
}: GraphEditorHeaderProps) {
  const inScene = scene !== undefined
  const phone = useScenePhone() && inScene
  // Scène au téléphone : le graphe se lit (story 20.18 lot A, README § 12). Créer, générer, disposer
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
    isSaving: isGraphSaving,
    hasUnsavedChanges,
    lastSaveError,
    lastSavedAt,
    syncStatus,
    createEmptyNode,
    addNode,
    setSelectedNode,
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

  const {
    toolbarRef,
    isNarrow: isNarrowLayout,
    chrome,
    chromeStyles,
    rootLayout,
  } = useGraphToolbarLayoutMode({ showSearchBar })
  // La scène n'a qu'une rangée d'outils (lot A, bureau) : le repli étroit arrive avec le lot D.
  const isNarrowToolbar = inScene ? false : isNarrowLayout

  const renameAllowed = useRenameMechanicStore((state) => state.allowed)
  const openRenameMechanic = useRenameMechanicStore((state) => state.openRename)
  const openRename = useCallback(() => openRenameMechanic(), [openRenameMechanic])
  const versionsAllowed = useVersionsDrawerStore((state) => state.drawerAllowed)
  const openSceneVersions = useVersionsDrawerStore((state) => state.openScene)

  const { renderActionsMenuItems, renderQualityMenuItems } = useGraphToolbarMenuItems({
    chrome,
    hasActiveDialogue,
    canEditGraph: graphWritable,
    publishToPalette: inScene,
    canvasHidden: scene?.canvasHidden,
    revealCanvas: scene?.revealCanvas,
    onRenameMechanic: inScene && renameAllowed && graphWritable ? openRename : undefined,
    onSceneVersions: inScene && versionsAllowed ? openSceneVersions : undefined,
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

  const toolsRowProps = {
    mode: (isNarrowToolbar ? 'narrow-actions' : 'comfort-tools') as 'narrow-actions' | 'comfort-tools',
    isNarrowToolbar,
    chrome,
    chromeStyles,
    canEditGraph: graphWritable,
    canOpenGraphActions: canOpenGraphActions ?? canEditGraph,
    omitActionsMenu: inScene,
    hasActiveDialogue,
    canUndoNow,
    canRedoNow,
    undo,
    redo,
    showSearchBar,
    setShowSearchBar,
    setHighlightedNodes,
    showAutoLayoutDropdown,
    setShowAutoLayoutDropdown,
    autoLayoutDropdownRef,
    layoutDirection,
    textCardsLayout: inScene,
    layoutSpacingMode,
    setLayoutSpacingMode,
    handleAutoLayout,
    showActionsDropdown,
    setShowActionsDropdown,
    actionsDropdownRef,
    actionsDropdownBtnRef,
    showValidationToolsDropdown,
    setShowValidationToolsDropdown,
    validationToolsDropdownRef,
    renderActionsMenuItems,
    renderQualityMenuItems,
    showShortcutsTooltip,
    setShowShortcutsTooltip,
    selectedNodeId,
    onToggleScenarioPlaythrough:
      onToggleScenarioPlaythrough ?? onToggleDialoguePreview,
  }

  const statusRowProps = {
    isNarrowToolbar,
    chrome,
    selectedNodeIds,
    canEditGraph: graphWritable,
    onBatchDeleteClick: handleBatchDeleteSelection,
    onBatchTagApply,
    onBatchValidateClick: handleBatchValidateSelection,
    onBatchGenerateClick: handleBatchGenerateSelection,
    isBatchGenerating,
    nodes,
    edges,
    graphValidationErrors,
    intentionalCycles,
    showValidationPanel,
    setShowValidationPanel,
    activeDialogueFilename,
    lastSaveError,
    isGraphSaving,
    hasUnsavedChanges,
    lastSavedAt,
    syncStatus,
  }

  if (inScene) {
    const viewBarSlot = scene.viewBarSlot
    return (
      <div
        ref={toolbarRef}
        data-testid="graph-editor-toolbar"
        data-graph-toolbar-narrow="false"
        data-graph-toolbar-scene="true"
        style={buildGraphToolbarRootStyle(false, chrome, rootLayout)}
      >
        <div
          data-testid="graph-editor-toolbar-tools"
          data-graph-toolbar-compact-desktop="false"
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            flexDirection: 'row',
            gap: 14,
            alignItems: 'center',
            flexWrap: 'nowrap',
          }}
        >
          <GraphToolbarStatusRow {...statusRowProps} segments={['batch']} />
          <GraphToolbarToolsRow {...toolsRowProps} mode="comfort-tools" />
          <div aria-hidden style={{ flex: 1, minWidth: 0 }} />
          <GraphToolbarStatusRow {...statusRowProps} segments={['health']} />
        </div>
        {viewBarSlot &&
          createPortal(
            <>
              {canEditGraph && (
                <GraphToolbarUndoRedoButtons
                  variant="scene-view-bar"
                  chrome={chrome}
                  chromeStyles={chromeStyles}
                  canUndoNow={canUndoNow}
                  canRedoNow={canRedoNow}
                  undo={undo}
                  redo={redo}
                />
              )}
              <GraphActionsDropdown
                canEditGraph={canEditGraph}
                menuEnabled={canOpenGraphActions ?? canEditGraph}
                isNarrow={false}
                graphChromeTouch={
                  phone ? { ...chromeStyles.graphChromeTouch, minHeight: SCENE_TOUCH_TARGET_PX } : chromeStyles.graphChromeTouch
                }
                buttonPadding={chromeStyles.effectiveButtonPadding}
                buttonFontSizeRem={chromeStyles.effectiveButtonFontSizeRem}
                groupGapRem={chrome.groupGapRem}
                actionsDropdownRef={actionsDropdownRef}
                actionsDropdownBtnRef={actionsDropdownBtnRef}
                showActionsDropdown={showActionsDropdown}
                setShowActionsDropdown={setShowActionsDropdown}
                renderMenuItems={renderActionsMenuItems}
                triggerVariant="text"
                fixedMenu
              />
              {/* Vue Graphe seulement : la vue Script garde ↶ ↷ et Actions ▾, pas de lentille. Au
                  téléphone, le graphe se lit sans lentille (story 20.18 lot A). */}
              {!scene.canvasHidden && !phone && <SceneLensToggle />}
            </>,
            viewBarSlot,
          )}
      </div>
    )
  }

  return (
    <div
      ref={toolbarRef}
      data-testid="graph-editor-toolbar"
      data-graph-toolbar-narrow={isNarrowToolbar ? 'true' : 'false'}
      style={buildGraphToolbarRootStyle(isNarrowToolbar, chrome, rootLayout)}
    >
      <GraphToolbarTitleBlock
        isNarrowToolbar={isNarrowToolbar}
        headerSelector={headerSelector}
        chrome={chrome}
        chromeStyles={chromeStyles}
        canEditGraph={canEditGraph}
        canUndoNow={canUndoNow}
        canRedoNow={canRedoNow}
        undo={undo}
        redo={redo}
        hasActiveDialogue={hasActiveDialogue}
        showSearchBar={showSearchBar}
        setShowSearchBar={setShowSearchBar}
        setHighlightedNodes={setHighlightedNodes}
        nodeCount={nodes.length}
        edgeCount={edges.length}
      />
      <div
        data-testid="graph-editor-toolbar-tools"
        data-graph-toolbar-compact-desktop="false"
        style={{
          gridArea: isNarrowToolbar ? 'tools' : undefined,
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'row',
          gap: isNarrowToolbar ? `${chrome.groupGapRem}rem` : 14,
          alignItems: 'center',
          flexWrap: isNarrowToolbar ? 'wrap' : 'nowrap',
          justifyContent: 'flex-start',
          overflowX: isNarrowToolbar ? undefined : 'visible',
          overflowY: 'visible',
        }}
      >
        {isNarrowToolbar ? (
          <>
            <GraphToolbarToolsRow {...toolsRowProps} mode="narrow-actions" />
            <GraphToolbarStatusRow
              {...statusRowProps}
              toolsGroup={<GraphToolbarToolsGroup {...toolsRowProps} mode="comfort-tools" />}
            />
            {activeDialogueFilename ? (
              <OpenInSceneLink filename={activeDialogueFilename} />
            ) : (
              <ScenesHomeLink />
            )}
          </>
        ) : (
          <>
            <GraphToolbarStatusRow {...statusRowProps} segments={['batch']} />
            <GraphToolbarToolsRow {...toolsRowProps} mode="comfort-tools" />
            {/* Écran 2e : santé + save calés à droite de la rangée. */}
            <div aria-hidden style={{ flex: 1, minWidth: 0 }} />
            {activeDialogueFilename ? (
              <OpenInSceneLink filename={activeDialogueFilename} />
            ) : (
              <ScenesHomeLink />
            )}
            <GraphToolbarStatusRow {...statusRowProps} segments={['health', 'save']} />
          </>
        )}
      </div>
      {showSearchBar && isNarrowToolbar && (
        <div
          data-testid="graph-toolbar-search"
          style={{
            gridArea: isNarrowToolbar ? 'search' : undefined,
            width: '100%',
            minWidth: 0,
          }}
        >
          <GraphSearchBar
            embedded
            onClose={() => {
              toolbar.setShowSearchBar(false)
            }}
          />
        </div>
      )}
    </div>
  )
}

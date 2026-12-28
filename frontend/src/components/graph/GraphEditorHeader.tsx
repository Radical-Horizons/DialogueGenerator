/**
 * Barre du graphe d'une scène : outils, gestes de la sélection multiple et badge santé. ↶ ↷,
 * Actions ▾ et la lentille se rendent dans la barre de vue de l'enveloppe, par un portail. Invité :
 * les outils de lecture et la lentille seulement.
 */
import { createPortal } from 'react-dom'
import { useShallow } from 'zustand/react/shallow'
import { theme } from '../../theme'
import { redesignHairline } from '../../theme/redesignTokens'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { BatchOperationsMenu } from './BatchOperationsMenu'
import { GraphHealthBadge } from './GraphHealthBadge'
import { GraphToolbarToolsRow } from './GraphToolbarToolsRow'
import { GraphToolbarUndoRedoButtons } from './GraphToolbarUndoRedoButtons'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import { SceneLensToggle } from './SceneLensToggle'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { useReadOnlyReason, useSampleSceneReason } from '../../hooks/useSceneReadOnly'
import { NO_SCENE_REASON, PHONE_GRAPH_REASON, SCENE_LOADING_REASON } from '../../utils/inactiveReasons'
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
  onOpenPlayView,
  viewBarSlot,
  canvasHidden,
  revealCanvas,
}: GraphEditorHeaderProps) {
  const isGuest = useAuthStore(selectIsGuest)
  const phone = useScenePhone()
  // Au téléphone, le graphe se lit (story 20.18 lot A, README § 12). Créer, générer, disposer
  // et les gestes de sélection multiple s'y coupent, depuis toute vue : ils mèneraient au graphe en
  // lecture. Le Script écrit par ses propres gestes (emplacements, « + Réponse »).
  const readOnlyReason = useReadOnlyReason()
  const sampleReason = useSampleSceneReason()
  const graphWritable = canEditGraph && !phone && !readOnlyReason
  const sceneBlocked = canEditGraph ? null : hasActiveDialogue ? SCENE_LOADING_REASON : NO_SCENE_REASON
  const phoneBlocked = phone ? PHONE_GRAPH_REASON : null
  const { hasNodes, selectedNodeId, selectedNodeIds, setHighlightedNodes, canUndoNow, canRedoNow } = useGraphStore(
    useShallow((s) => ({
      hasNodes: s.nodes.length > 0,
      selectedNodeId: s.selectedNodeId,
      selectedNodeIds: s.selectedNodeIds,
      setHighlightedNodes: s.setHighlightedNodes,
      canUndoNow: s.undoStack.length > 0,
      canRedoNow: s.redoStack.length > 0,
    }))
  )

  const {
    showAutoLayoutDropdown,
    setShowAutoLayoutDropdown,
    showActionsDropdown,
    setShowActionsDropdown,
    showValidationToolsDropdown,
    setShowValidationToolsDropdown,
    showValidationPanel,
    setShowValidationPanel,
    showShortcutsTooltip,
    setShowShortcutsTooltip,
    showSearchBar,
    setShowSearchBar,
    layoutDirection,
    layoutSpacingMode,
    setLayoutSpacingMode,
    autoLayoutDropdownRef,
    actionsDropdownRef,
    actionsDropdownBtnRef,
    validationToolsDropdownRef,
    handleAutoLayout,
    undo,
    redo,
  } = toolbar

  const renameAllowed = useRenameMechanicStore((state) => state.allowed)
  const openRenameMechanic = useRenameMechanicStore((state) => state.openRename)
  const versionsAllowed = useDrawerStore((state) => state.allowed.versions)
  const openDrawer = useDrawerStore((state) => state.openDrawer)

  const { renderActionsMenuItems, renderQualityMenuItems } = useGraphToolbarMenuItems({
    ...toolbar,
    hasActiveDialogue,
    sceneBlocked,
    readOnlyReason,
    sampleReason,
    phone,
    canvasHidden,
    revealCanvas,
    onRenameMechanic: renameAllowed && graphWritable ? () => openRenameMechanic() : undefined,
    onSceneVersions: versionsAllowed ? () => openDrawer({ kind: 'versions', nodeId: null }) : undefined,
    onOpenPlayView,
    hasNodes,
    selectedNodeId,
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
      {!isGuest && (
        <BatchOperationsMenu
          selectedNodeIds={selectedNodeIds}
          blockedReason={sceneBlocked ?? readOnlyReason ?? phoneBlocked}
          validateBlockedReason={sceneBlocked ?? phoneBlocked}
          onBatchDeleteClick={handleBatchDeleteSelection}
          onBatchTagApply={onBatchTagApply}
          onBatchValidateClick={handleBatchValidateSelection}
          onBatchGenerateClick={handleBatchGenerateSelection}
          isBatchGenerating={isBatchGenerating}
        />
      )}
      <GraphToolbarToolsRow
        sceneBlocked={sceneBlocked}
        readOnlyReason={readOnlyReason}
        phone={phone}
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
      {!isGuest && (
        <GraphHealthBadge
          showValidationPanel={showValidationPanel}
          setShowValidationPanel={setShowValidationPanel}
        />
      )}
      {viewBarSlot &&
        createPortal(
          <>
            {canEditGraph && !readOnlyReason && (
              <GraphToolbarUndoRedoButtons
                canUndoNow={canUndoNow}
                canRedoNow={canRedoNow}
                undo={undo}
                redo={redo}
              />
            )}
            {!isGuest && (
              <GraphActionsDropdown
                blockedReason={sceneBlocked}
                actionsDropdownRef={actionsDropdownRef}
                actionsDropdownBtnRef={actionsDropdownBtnRef}
                showActionsDropdown={showActionsDropdown}
                setShowActionsDropdown={setShowActionsDropdown}
                renderMenuItems={renderActionsMenuItems}
                fixedMenu
              />
            )}
            {/* Vue Graphe seulement : la vue Script garde ↶ ↷ et Actions ▾, pas de lentille. Au
                téléphone, le graphe se lit sans lentille (story 20.18 lot A). */}
            {!canvasHidden && !phone && <SceneLensToggle />}
          </>,
          viewBarSlot,
        )}
    </div>
  )
}

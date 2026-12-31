/**
 * Commandes du graphe d'une scène, rendues par portail dans la barre de vue de l'enveloppe : seules
 * ↶ ↷ et Actions ▾ y restent hors du Graphe. Une sélection multiple ajoute sa rangée sur le canvas.
 * Invité : les outils de lecture et la lentille seulement.
 */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useShallow } from 'zustand/react/shallow'
import { layer } from '../../theme/layers'
import { redesignHairline, redesignSurface } from '../../theme/redesignTokens'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import type { UseGraphToolbarReturn } from '../../hooks/useGraphToolbar'
import { BatchOperationsMenu } from './BatchOperationsMenu'
import { GraphHealthBadge } from './GraphHealthBadge'
import { GraphPathCrumb } from './GraphPathCrumb'
import { GraphToolbarLayoutDropdown } from './GraphToolbarLayoutDropdown'
import { GraphToolbarToolsRow } from './GraphToolbarToolsRow'
import { GraphToolbarUndoRedoButtons } from './GraphToolbarUndoRedoButtons'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import { SceneLensToggle } from './SceneLensToggle'
import { useScenePhone } from '../../hooks/useSceneBinderLayout'
import { useReadOnlyReason, useSampleSceneReason } from '../../hooks/useSceneReadOnly'
import { NO_SCENE_REASON, PHONE_GRAPH_REASON, SCENE_LOADING_REASON } from '../../utils/inactiveReasons'
import { GRAPH_SELECTION_ROW_PX } from './graphToolbarConstants'
import { useBarRoom } from './useBarRoom'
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
  /** « Preview scénario » de Qualités ▾. */
  onOpenPlayView: () => void
  /** Emplacement de la barre de vue ; `null` tant que l'enveloppe ne l'a pas monté. */
  viewBarSlot: HTMLElement | null
  /** Emplacement du fil, entre les onglets et les commandes. */
  crumbSlot: HTMLElement | null
  canvasHidden: boolean
  /** Montre la vue Graphe, où s'ouvrent les commandes d'Actions ▾. */
  revealCanvas: () => void
}

/** Posée sur le canvas, sans le pousser : les cartes ne bougent pas pendant qu'on les choisit. */
function SelectionRow({ children }: { children: ReactNode }) {
  return (
    <div style={{ flex: 'none', height: 0, position: 'relative', zIndex: layer.canvasControl }}>
      <div
        data-testid="graph-selection-row"
        style={{
          boxSizing: 'border-box',
          width: '100%',
          minHeight: GRAPH_SELECTION_ROW_PX,
          padding: '5px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 9,
          borderBottom: `1px solid ${redesignHairline.standard}`,
          background: redesignSurface.base,
        }}
      >
        {children}
      </div>
    </div>
  )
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
  crumbSlot,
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

  const barRoom = useBarRoom(viewBarSlot)
  // L'invité n'a ni Actions ▾ ni outils d'auteur : sa barre a toujours la place.
  const room = isGuest ? 'wide' : barRoom
  const folded = !canvasHidden && room === 'small'
  const { setShowSearchBar } = toolbar
  const toggleSearch = () =>
    setShowSearchBar((shown) => {
      if (shown) setHighlightedNodes([])
      return !shown
    })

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
    foldQuality: folded,
    foldedSearch: folded ? toggleSearch : undefined,
  })

  return (
    <>
      {!isGuest && selectedNodeIds.length > 1 && (
        <SelectionRow>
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
        </SelectionRow>
      )}
      {!canvasHidden && crumbSlot && createPortal(<GraphPathCrumb />, crumbSlot)}
      {viewBarSlot &&
        createPortal(
          <>
            {canEditGraph && !readOnlyReason && (
              <GraphToolbarUndoRedoButtons
                canUndoNow={canUndoNow}
                canRedoNow={canRedoNow}
                undo={toolbar.undo}
                redo={toolbar.redo}
              />
            )}
            {!canvasHidden && !isGuest && !phone && (
              <GraphToolbarLayoutDropdown {...toolbar} blockedReason={sceneBlocked ?? readOnlyReason} />
            )}
            {!isGuest && (
              <GraphActionsDropdown
                blockedReason={sceneBlocked}
                actionsDropdownRef={toolbar.actionsDropdownRef}
                showActionsDropdown={toolbar.showActionsDropdown}
                setShowActionsDropdown={toolbar.setShowActionsDropdown}
                renderMenuItems={renderActionsMenuItems}
                fixedMenu
              />
            )}
            {!canvasHidden && (
              <>
                <GraphToolbarToolsRow
                  {...toolbar}
                  sceneBlocked={sceneBlocked}
                  hasActiveDialogue={hasActiveDialogue}
                  showQuality={!isGuest && !folded}
                  showSearch={!folded}
                  toggleSearch={toggleSearch}
                  renderQualityMenuItems={renderQualityMenuItems}
                />
                <span aria-hidden="true" style={{ flex: 1, minWidth: 0 }} />
                {!isGuest && (
                  <GraphHealthBadge
                    short={room !== 'wide'}
                    showValidationPanel={toolbar.showValidationPanel}
                    setShowValidationPanel={toolbar.setShowValidationPanel}
                  />
                )}
                {/* Au téléphone, le graphe se lit sans lentille (story 20.18 lot A). */}
                {!phone && <SceneLensToggle room={room} />}
              </>
            )}
          </>,
          viewBarSlot,
        )}
    </>
  )
}

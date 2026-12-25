/**
 * Graphe d'une scène : barre d'outils, canvas à cartes de texte et panneaux d'analyse flottants.
 * Orchestrateur léger : délègue la logique aux hooks et les blocs JSX aux composants dédiés. Le
 * classeur, le titre, la fiche et l'état d'enregistrement appartiennent à l'enveloppe (`SceneShell`).
 */
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
} from 'react'
import { createPortal } from 'react-dom'
import { ReactFlowProvider } from 'reactflow'
import { useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { useAuthStore } from '../../store/authStore'
import { GraphCanvas } from './GraphCanvas'
import { JumpToNodeModal } from './JumpToNodeModal'
import { NodePromptViewer } from './NodePromptViewer'
import { GraphFiltersPanel } from './GraphFiltersPanel'
import { GraphSearchBar } from './GraphSearchBar'
import { GraphEditorHeader } from './GraphEditorHeader'
import { GraphHistoryAnnouncer } from './GraphHistoryAnnouncer'
import { GraphSaveStatusAnnouncer } from './GraphSaveStatusAnnouncer'
import { GraphContextBreadcrumb } from './GraphContextBreadcrumb'
import { SceneFirstSlot } from '../scene/SceneFirstSlot'
import { ExportDownloadBanner } from '../unityDialogues/ExportDownloadBanner'
import { ExportPreviewModal } from '../unityDialogues/ExportPreviewModal'
import { GraphValidationPanel } from './GraphValidationPanel'
import { GraphQualityLlmPanel } from './GraphQualityLlmPanel'
import { GraphAiSlopPanel } from './GraphAiSlopPanel'
import { GraphContextDroppingPanel } from './GraphContextDroppingPanel'
import { FlowSimulationPanel } from './FlowSimulationPanel'
import { useSceneWriteSlots } from './sceneWriteSlots'
import { Link } from 'react-router-dom'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { GameSystemsIntegrationPanel } from './systems/GameSystemsIntegrationPanel'
import { SceneDrawerModal } from '../scene/shell/SceneDrawerModal'
import { ContextRulesEditor } from '../context/ContextRulesEditor'
import { SchemaValidationPanel } from './SchemaValidationPanel'
import { BatchValidationReportModal } from './BatchValidationReportModal'
import { DialogueCostModal } from './DialogueCostModal'
import { GraphExportFormatDialog } from './GraphExportFormatDialog'
import { useGraphStore } from '../../store/graphStore'
import { textCardsDirection } from '../../utils/textCardLayout'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useTemplateSessionStore } from '../../store/templateSessionStore'
import { useToast } from '../shared'
import { theme } from '../../theme'
import { redesignAccent, redesignMonoLabelStyle, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import { resolveGraphRouteTarget } from './graphRouteTarget'
import { useDialogueLoader } from '../../hooks/useDialogueLoader'
import { useGraphToolbar } from '../../hooks/useGraphToolbar'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useBatchOperations } from '../../hooks/useBatchOperations'
import { useBatchGenerateFromNodes } from '../../hooks/useBatchGenerateFromNodes'
import { BatchGenerateFromNodesModal } from './BatchGenerateFromNodesModal'
import { usageDialogueId } from '../../utils/usageDialogueId'
import { SceneLoading } from '../scene/shell/SceneLoading'

interface GraphEditorProps {
  routeDialogueId?: string
  onActiveDialogueDeleted?: () => void
  /** Emplacement de la barre de vue où rendre ↶ ↷ et Actions ▾. */
  sceneViewBarSlot?: HTMLElement | null
  /** Au-dessus des trois vues : « Télécharger » l'export y reste visible hors de la vue Graphe. */
  exportBannerSlot?: HTMLElement | null
  /**
   * Vue active de l'enveloppe. Hors Graphe, le canvas est masqué : ses
   * raccourcis (Suppr, flèches, CTRL+J…) se taisent et l'export image disparaît d'Actions ▾.
   */
  sceneView?: 'script' | 'graphe' | 'jouer'
  /** Montre la vue Graphe (une commande d'Actions ▾ s'y ouvre). */
  onShowGraphView: () => void
  /** La liste des scènes est à relire (titre changé, enregistrement, génération). */
  onDialogueListChanged?: () => void
  /** Répliques annoncées par le classeur, pour « CHARGEMENT · n RÉPLIQUES ». */
  sceneReplyCount?: number | null
}

/**
 * Monté dans toutes les vues de la scène : `memo` et des champs dérivés du store (jamais `nodes`),
 * sinon chaque frappe du Script redessinerait la barre et les panneaux masqués.
 */
export const GraphEditor = memo(function GraphEditor({
  routeDialogueId,
  onActiveDialogueDeleted,
  sceneViewBarSlot = null,
  exportBannerSlot = null,
  sceneView = 'graphe',
  onShowGraphView,
  onDialogueListChanged,
  sceneReplyCount = null,
}: GraphEditorProps) {
  // Le graphe quitté reste dans le store sans que rien ne l'enregistre plus : un « Annuler » venu
  // d'ailleurs (toast, autre écran) ne doit pas y écrire.
  useLayoutEffect(() => () => useGraphStore.getState().clearUndoHistory(), [])
  const toast = useToast()
  const queryClient = useQueryClient()
  const contextDroppingWarning = useTemplateSessionStore((s) => s.contextDroppingWarning)
  const setContextDroppingWarning = useTemplateSessionStore((s) => s.setContextDroppingWarning)

  useEffect(() => {
    if (!contextDroppingWarning) {
      return
    }
    toast(contextDroppingWarning, 'warning')
    setContextDroppingWarning(null)
  }, [contextDroppingWarning, toast, setContextDroppingWarning])

  const routeTarget = useMemo(
    () => resolveGraphRouteTarget(routeDialogueId),
    [routeDialogueId]
  )

  const {
    isLoadingDialogue,
    activeDialogueFilename,
    hasActiveDialogue,
  } = useDialogueLoader(toast, routeTarget, { onActiveDialogueDeleted, onDialogueListChanged })

  const {
    hasNodes,
    selectedNodeIds,
    graphValidationErrors,
    loreExplicitValidationSummary,
    isGraphLoading,
    graphDocumentId,
    layoutDirection,
  } = useGraphStore(
    useShallow((s) => ({
      hasNodes: s.nodes.length > 0,
      selectedNodeIds: s.selectedNodeIds,
      graphValidationErrors: s.validationErrors,
      loreExplicitValidationSummary: s.loreExplicitValidationSummary,
      isGraphLoading: s.isLoading,
      graphDocumentId: s.documentId,
      layoutDirection: textCardsDirection(s.layout),
    }))
  )

  const loreDialogueScopeKey = activeDialogueFilename ?? graphDocumentId ?? 'untitled'

  const canvasHidden = sceneView !== 'graphe'
  const toolbar = useGraphToolbar(
    toast,
    activeDialogueFilename,
    isLoadingDialogue,
    canvasHidden,
    layoutDirection
  )
  // Au-dessus des trois vues, le bandeau d'une autre scène passerait pour celui de la scène ouverte.
  const { dismissExportDownload } = toolbar
  useEffect(() => dismissExportDownload, [routeDialogueId, dismissExportDownload])
  const {
    showValidationPanel,
    showQualityLlmPanel,
    showAiSlopPanel,
    showContextDroppingPanel,
    showFlowSimulationPanel,
    showGameSystemsIntegrationPanel,
    setShowGameSystemsIntegrationPanel,
    showContextRulesModal,
    setShowContextRulesModal,
    showSchemaValidationPanel,
    schemaValidationLoading,
    schemaValidationIsValid,
    schemaValidationErrors,
    schemaValidationErrorCount,
    schemaValidationWarnings,
    schemaValidationStructuredErrors,
    handleToggleSchemaValidation,
    handleSchemaIssueClick,
    showCostBreakdown,
    setShowCostBreakdown,
    showExportFormatDialog,
    setShowExportFormatDialog,
    showJumpToNodeModal,
    setShowJumpToNodeModal,
    showFiltersPanel,
    setShowFiltersPanel,
    actionsDropdownBtnRef,
    handleExportPNG,
    handleExportSVG,
  } = toolbar

  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const canEditGraph =
    hasActiveDialogue && !isGraphLoading && !isLoadingDialogue && !isGuest
  const canOpenGraphActions =
    hasActiveDialogue && !isGraphLoading && !isLoadingDialogue

  // P, « Jouer » et « Preview scénario » ouvrent la vue Jouer : l'enveloppe sert la demande. Invité compris.
  const openPlayView = useCallback(() => useGraphViewStore.getState().requestPlayView(), [])

  // Un résultat posé change le coût du dialogue et la liste des scènes.
  const onWriteSlotArrival = useCallback(() => {
    onDialogueListChanged?.()
    if (activeDialogueFilename) {
      queryClient.invalidateQueries({ queryKey: ['dialogue-costs', usageDialogueId(activeDialogueFilename)] })
    }
    queryClient.invalidateQueries({ queryKey: ['all-dialogues-costs'] })
  }, [onDialogueListChanged, activeDialogueFilename, queryClient])
  useSceneWriteSlots({
    filename: activeDialogueFilename ?? null,
    loading: isGraphLoading || isLoadingDialogue,
    toast,
    onArrival: onWriteSlotArrival,
  })

  // Popover « Santé de la scène » (story 20.14) : ouvre la fenêtre existante de la vérification
  // demandée, et montre le graphe s'il était masqué.
  const sceneCheckRequest = useGraphViewStore((s) => s.sceneCheckRequest)
  useEffect(() => {
    if (!sceneCheckRequest) return
    const view = useGraphViewStore.getState()
    view.clearSceneCheckRequest(sceneCheckRequest.seq)
    const { kind } = sceneCheckRequest
    if (kind === 'cycles' || kind === 'lore') {
      const graph = useGraphStore.getState()
      void (kind === 'lore' ? graph.validateLoreExplicit() : graph.validateGraph())
      toolbar.setShowValidationPanel(true)
    } else if (kind === 'quality') {
      toolbar.setShowQualityLlmPanel(true)
    } else {
      toolbar.setShowContextDroppingPanel(true)
    }
    view.requestRevealGraph()
  }, [sceneCheckRequest, toolbar])

  useKeyboardShortcuts(
    [
      {
        key: 'p',
        handler: () => openPlayView(),
        description: 'Vue Jouer de la scène',
        enabled: canOpenGraphActions && sceneView !== 'jouer',
        preventDefault: true,
      },
    ],
    [openPlayView, canOpenGraphActions, sceneView],
  )

  const {
    handleBatchDeleteSelection,
    handleBatchTagSelection,
    handleBatchValidateSelection,
    showValidationReportForSelection,
    setShowValidationReportForSelection,
  } = useBatchOperations(toast)

  const {
    isGenerating: isBatchGenerating,
    progress: batchGenerateProgress,
    report: batchGenerateReport,
    showModal: showBatchGenerateModal,
    setShowModal: setShowBatchGenerateModal,
    dismissReport: dismissBatchGenerateReport,
    startBatchGenerate,
    cancelBatchGenerate,
    retryFailedParents,
  } = useBatchGenerateFromNodes(toast)

  /** Lore explicite peut n’ajouter aucune entrée dans validationErrors (graphe OK) : afficher quand même le résumé. */
  const showValidationOverlay =
    showValidationPanel &&
    (graphValidationErrors.length > 0 || Boolean(loreExplicitValidationSummary))

  return (
    <div
      data-testid="graph-editor"
      style={{
        display: 'flex',
        height: '100%',
        width: '100%',
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        flex: 1,
      }}
    >
      <GraphHistoryAnnouncer />
      <GraphSaveStatusAnnouncer />
      <div
        style={{
          boxSizing: 'border-box',
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          overflow: 'hidden',
          backgroundColor: theme.background.panel,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <GraphEditorHeader
          toolbar={toolbar}
          hasActiveDialogue={hasActiveDialogue}
          onBatchTagApply={handleBatchTagSelection}
          handleBatchValidateSelection={handleBatchValidateSelection}
          handleBatchGenerateSelection={() => void startBatchGenerate()}
          isBatchGenerating={isBatchGenerating}
          handleBatchDeleteSelection={handleBatchDeleteSelection}
          canEditGraph={canEditGraph}
          canOpenGraphActions={canOpenGraphActions}
          onOpenPlayView={openPlayView}
          viewBarSlot={sceneViewBarSlot}
          canvasHidden={canvasHidden}
          revealCanvas={onShowGraphView}
        />

        <GraphContextBreadcrumb />

        {toolbar.lastExportDownload &&
          exportBannerSlot &&
          createPortal(
            <ExportDownloadBanner
              exportDownload={toolbar.lastExportDownload}
              isDownloading={toolbar.isExportDownloading}
              onDownload={toolbar.handleDownloadLastExport}
              onDismiss={toolbar.dismissExportDownload}
            />,
            exportBannerSlot,
          )}

        <ExportPreviewModal
          isOpen={toolbar.previewOpen}
          mode={toolbar.previewMode}
          isLoading={toolbar.previewLoading}
          error={toolbar.previewError}
          singlePreview={toolbar.singlePreview}
          batchPreview={toolbar.batchPreview}
          isExporting={toolbar.isExportingFromPreview}
          onClose={toolbar.closePreview}
          onExport={toolbar.handleExportFromPreview}
        />

        {/* Contenu graphe */}
        {isLoadingDialogue || isGraphLoading ? (
          /* Même chargement que le Script, en filets (board `Etats` 05, story 20.10). */
          <SceneLoading replyCount={sceneReplyCount} />
        ) : !hasActiveDialogue && !hasNodes ? (
          /* Panneau vide du design system : ni emoji ni icône — une étiquette mono,
             puis la phrase qui dit ce qui s'affichera ici. */
          <div
            data-testid="graph-empty-state"
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: redesignSpacing.sm,
              padding: redesignSpacing.xl,
              textAlign: 'center',
            }}
          >
            <span
              style={{
                ...redesignMonoLabelStyle,
                fontSize: '10px',
                letterSpacing: '0.12em',
                color: redesignText.label,
              }}
            >
              Graphe
            </span>
            <p
              style={{
                margin: 0,
                maxWidth: 420,
                fontSize: '13px',
                lineHeight: 1.55,
                color: redesignText.secondary,
              }}
            >
              {/* État vide qui dit quoi faire (story 20.18 lot C, board `Gestes` n° 06). */}
              Choisissez une scène dans la liste à gauche, ou ouvrez-en une depuis{' '}
              <Link to={SCENE_PATH} style={{ color: redesignAccent.text }}>
                l'Accueil
              </Link>
              {' '}: son graphe s'affichera ici, prêt à lire et à modifier.
            </p>
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              position: 'relative',
              backgroundColor: theme.background.panel,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              data-testid="graph-canvas"
              style={{
                flex: 1,
                minHeight: 0,
                minWidth: 0,
                overflow: 'hidden',
                position: 'relative',
              }}
            >
              {toolbar.showSearchBar && (
                <GraphSearchBar
                  onClose={() => {
                    toolbar.setShowSearchBar(false)
                  }}
                />
              )}
              <ReactFlowProvider>
                <GraphCanvas hidden={canvasHidden} />
              </ReactFlowProvider>
              <SceneFirstSlot />
            </div>
            {showGameSystemsIntegrationPanel ? (
              <GameSystemsIntegrationPanel
                onClose={() => setShowGameSystemsIntegrationPanel(false)}
              />
            ) : null}
            {showValidationOverlay && (
              <GraphValidationPanel
                validationErrors={graphValidationErrors}
                loreExplicitSummary={loreExplicitValidationSummary}
                loreDialogueScopeKey={loreDialogueScopeKey}
                onClose={() => toolbar.setShowValidationPanel(false)}
              />
            )}
            {showQualityLlmPanel && (
              <GraphQualityLlmPanel
                onClose={() => toolbar.setShowQualityLlmPanel(false)}
              />
            )}
            {showAiSlopPanel && (
              <GraphAiSlopPanel onClose={() => toolbar.setShowAiSlopPanel(false)} />
            )}
            {showContextDroppingPanel && (
              <GraphContextDroppingPanel
                onClose={() => toolbar.setShowContextDroppingPanel(false)}
              />
            )}
            {showFlowSimulationPanel && (
              <FlowSimulationPanel
                onClose={() => toolbar.setShowFlowSimulationPanel(false)}
              />
            )}
            <SchemaValidationPanel
              isOpen={showSchemaValidationPanel}
              isLoading={schemaValidationLoading}
              isValid={schemaValidationIsValid}
              errors={schemaValidationErrors}
              errorCount={schemaValidationErrorCount}
              warnings={schemaValidationWarnings}
              structuredErrors={schemaValidationStructuredErrors}
              onClose={handleToggleSchemaValidation}
              onIssueClick={handleSchemaIssueClick}
            />
            {showCostBreakdown && !isGuest && activeDialogueFilename && (
              <DialogueCostModal
                filename={activeDialogueFilename}
                onClose={() => setShowCostBreakdown(false)}
              />
            )}
          </div>
        )}
      </div>

      {/* Fenêtre ponctuelle d'Actions ▾ (story 20.15), hors du chargement du graphe ; dans
          `body` parce que le volet du graphe est masqué hors de la vue Graphe d'une scène. */}
      {showContextRulesModal &&
        createPortal(
          <SceneDrawerModal
            title="RÈGLES DE CONTEXTE"
            onClose={() => setShowContextRulesModal(false)}
            testId="context-rules-modal"
          >
            <ContextRulesEditor />
          </SceneDrawerModal>,
          document.body,
        )}

      {showExportFormatDialog && (
        <GraphExportFormatDialog
          onExportPNG={handleExportPNG}
          onExportSVG={handleExportSVG}
          onClose={() => setShowExportFormatDialog(false)}
        />
      )}

      <JumpToNodeModal
        isOpen={showJumpToNodeModal}
        onClose={() => setShowJumpToNodeModal(false)}
      />
      <GraphFiltersPanel
        isOpen={showFiltersPanel}
        onClose={() => {
          setShowFiltersPanel(false)
          requestAnimationFrame(() => actionsDropdownBtnRef.current?.focus())
        }}
      />
      <BatchValidationReportModal
        isOpen={showValidationReportForSelection}
        onClose={() => setShowValidationReportForSelection(false)}
        validationErrors={graphValidationErrors}
        selectedNodeIds={selectedNodeIds}
      />
      <BatchGenerateFromNodesModal
        open={showBatchGenerateModal}
        isGenerating={isBatchGenerating}
        progress={batchGenerateProgress}
        report={batchGenerateReport}
        onClose={() => {
          setShowBatchGenerateModal(false)
          dismissBatchGenerateReport()
        }}
        onCancel={cancelBatchGenerate}
        onRetryFailed={() => void retryFailedParents()}
      />
      <NodePromptViewer />
    </div>
  )
})

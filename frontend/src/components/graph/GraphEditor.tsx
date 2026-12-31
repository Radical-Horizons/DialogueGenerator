/**
 * Graphe d'une scène : commandes de la barre de vue, canvas à cartes de texte et panneaux d'analyse flottants.
 * Orchestrateur léger : délègue la logique aux hooks et les blocs JSX aux composants dédiés. Le
 * classeur, le titre, la fiche et l'état d'enregistrement appartiennent à l'enveloppe (`SceneShell`).
 */
import { memo, useCallback, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { ReactFlowProvider } from 'reactflow'
import { useQueryClient } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { useBatchGenerateFromNodes } from '../../hooks/useBatchGenerateFromNodes'
import { useBatchOperations } from '../../hooks/useBatchOperations'
import { useContextDroppingToast } from '../../hooks/useContextDroppingToast'
import { useDialogueLoader } from '../../hooks/useDialogueLoader'
import { useGraphToolbar } from '../../hooks/useGraphToolbar'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { theme } from '../../theme'
import { textCardsDirection } from '../../utils/textCardLayout'
import { usageDialogueId } from '../../utils/usageDialogueId'
import { SceneFirstSlot } from '../scene/SceneFirstSlot'
import { SceneLoading } from '../scene/shell/SceneLoading'
import { useToast } from '../shared'
import { ExportDownloadBanner } from '../unityDialogues/ExportDownloadBanner'
import { ExportPreviewModal } from '../unityDialogues/ExportPreviewModal'
import { BatchGenerateFromNodesModal } from './BatchGenerateFromNodesModal'
import { BatchValidationReportModal } from './BatchValidationReportModal'
import { registerFocusFallback } from '../../utils/returnFocus'
import { focusSelectedCard } from './focusSelectedCard'
import { GraphActionWindows } from './GraphActionWindows'
import { GraphCanvas } from './GraphCanvas'
import { GraphEditorHeader } from './GraphEditorHeader'
import { GraphEmptyState } from './GraphEmptyState'
import { GraphSearchBar } from './GraphSearchBar'
import { GraphToolPanels } from './GraphToolPanels'
import { NodePromptViewer } from './NodePromptViewer'
import { useSceneWriteSlots } from './sceneWriteSlots'
import { useSceneCheckRequest } from './useSceneCheckRequest'

interface GraphEditorProps {
  /** Scène de l'adresse, telle que `sceneRoute` l'a lue : décodée, sans extension. */
  routeDialogueId?: string
  onActiveDialogueDeleted?: () => void
  /** Emplacement de la barre de vue où rendre les commandes du graphe. */
  sceneViewBarSlot?: HTMLElement | null
  /** Emplacement du fil, dans la même barre. */
  sceneCrumbSlot?: HTMLElement | null
  /** Emplacement au-dessus des vues : ce que l'auteur doit lire dans celle où il se trouve. */
  sceneNoticeSlot?: HTMLElement | null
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
  sceneCrumbSlot = null,
  sceneNoticeSlot = null,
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
  useContextDroppingToast(toast)

  const { isLoadingDialogue, activeDialogueFilename, hasActiveDialogue } = useDialogueLoader(
    toast,
    routeDialogueId ?? null,
    { onActiveDialogueDeleted, onDialogueListChanged },
  )
  const { isGraphLoading, layoutDirection } = useGraphStore(
    useShallow((s) => ({
      isGraphLoading: s.isLoading,
      layoutDirection: textCardsDirection(s.layout),
    }))
  )
  const isLoading = isGraphLoading || isLoadingDialogue

  const canvasHidden = sceneView !== 'graphe'
  useEffect(() => registerFocusFallback(focusSelectedCard), [])

  const toolbar = useGraphToolbar(
    toast,
    activeDialogueFilename,
    isLoadingDialogue,
    canvasHidden,
    layoutDirection
  )
  useSceneCheckRequest(toolbar)
  // Au-dessus des vues, le bandeau d'une autre scène passerait pour celui de la scène ouverte.
  const { dismissExportDownload } = toolbar
  useEffect(() => dismissExportDownload, [routeDialogueId, dismissExportDownload])

  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const graphReady = hasActiveDialogue && !isLoading
  const canEditGraph = graphReady && !isGuest

  // P et « Preview scénario » ouvrent la vue Jouer : l'enveloppe sert la demande. Invité compris.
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
    filename: activeDialogueFilename,
    loading: isLoading,
    toast,
    onArrival: onWriteSlotArrival,
  })

  useKeyboardShortcuts(
    [
      {
        key: 'p',
        handler: () => openPlayView(),
        description: 'Vue Jouer de la scène',
        enabled: graphReady && sceneView !== 'jouer',
        preventDefault: true,
      },
    ],
    [openPlayView, graphReady, sceneView],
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
          onOpenPlayView={openPlayView}
          viewBarSlot={sceneViewBarSlot}
          crumbSlot={sceneCrumbSlot}
          canvasHidden={canvasHidden}
          revealCanvas={onShowGraphView}
        />

        {toolbar.lastExportDownload &&
          sceneNoticeSlot &&
          createPortal(
            <ExportDownloadBanner
              exportDownload={toolbar.lastExportDownload}
              isDownloading={toolbar.isExportDownloading}
              onDownload={toolbar.handleDownloadLastExport}
              onDismiss={toolbar.dismissExportDownload}
            />,
            sceneNoticeSlot,
          )}

        <ExportPreviewModal
          isOpen={toolbar.exportPreview !== null}
          mode="single"
          singlePreview={toolbar.exportPreview}
          onClose={toolbar.closePreview}
          onExport={toolbar.handleExportFromPreview}
        />

        {isLoading ? (
          /* Même chargement que le Script, en filets (board `Etats` 05, story 20.10). */
          <SceneLoading replyCount={sceneReplyCount} />
        ) : !hasActiveDialogue ? (
          <GraphEmptyState />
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
                <GraphSearchBar onClose={() => toolbar.setShowSearchBar(false)} />
              )}
              <ReactFlowProvider>
                <GraphCanvas hidden={canvasHidden} />
              </ReactFlowProvider>
              <SceneFirstSlot />
            </div>
            <GraphToolPanels toolbar={toolbar} activeDialogueFilename={activeDialogueFilename} view={sceneView} />
          </div>
        )}
      </div>

      <GraphActionWindows toolbar={toolbar} />
      {showValidationReportForSelection && (
        <BatchValidationReportModal onClose={() => setShowValidationReportForSelection(false)} />
      )}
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

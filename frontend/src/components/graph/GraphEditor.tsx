/**
 * Éditeur de graphe narratif avec sélecteur de dialogue.
 * Orchestrateur léger : délègue la logique aux hooks et les blocs JSX aux composants dédiés.
 * Structure : Liste de dialogues à gauche, graphe à droite.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import { ReactFlowProvider } from 'reactflow'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../../store/authStore'
import { UnityDialogueList } from '../unityDialogues/UnityDialogueList'
import { DialogueCombobox } from '../unityDialogues/DialogueCombobox'
import { GraphCanvas } from './GraphCanvas'
import { JumpToNodeModal } from './JumpToNodeModal'
import { GraphFiltersPanel } from './GraphFiltersPanel'
import { GraphSearchBar } from './GraphSearchBar'
import { AIGenerationPanel } from './AIGenerationPanel'
import { DeleteNodeConfirmModal } from './DeleteNodeConfirmModal'
import { GraphEditorHeader } from './GraphEditorHeader'
import { GraphHistoryAnnouncer } from './GraphHistoryAnnouncer'
import { GraphSaveStatusAnnouncer } from './GraphSaveStatusAnnouncer'
import { GraphContextBreadcrumb } from './GraphContextBreadcrumb'
import { SceneSheetBar } from '../scene/SceneSheetBar'
import { SceneFirstSlot } from '../scene/SceneFirstSlot'
import { JournalRecoveryBanner } from './JournalRecoveryBanner'
import { ExportDownloadBanner } from '../unityDialogues/ExportDownloadBanner'
import { BatchExportProgressBanner } from '../unityDialogues/BatchExportProgressBanner'
import { ExportPreviewModal } from '../unityDialogues/ExportPreviewModal'
import { NodeEditorPanel } from './NodeEditorPanel'
import { GraphValidationPanel } from './GraphValidationPanel'
import {
  GraphInspector,
  GraphInspectorEmpty,
  GraphInspectorNodeHeading,
  GraphInspectorPrimaryAction,
  type GraphInspectorTabDef,
} from './GraphInspector'
import { GraphInspectorNodeSummary } from './GraphInspectorNodeSummary'
import { useUiLayoutStore } from '../../store/uiLayoutStore'
import { GraphQualityLlmPanel } from './GraphQualityLlmPanel'
import { GraphAiSlopPanel } from './GraphAiSlopPanel'
import { GraphContextDroppingPanel } from './GraphContextDroppingPanel'
import { FlowSimulationPanel } from './FlowSimulationPanel'
import { ScenarioPlaythroughOverlay } from './playthrough/ScenarioPlaythroughOverlay'
import { GameSystemsIntegrationPanel } from './systems/GameSystemsIntegrationPanel'
import { SchemaValidationPanel } from './SchemaValidationPanel'
import { BatchValidationReportModal } from './BatchValidationReportModal'
import { DialogueCostModal } from './DialogueCostModal'
import { GraphExportFormatDialog } from './GraphExportFormatDialog'
import { useGraphStore } from '../../store/graphStore'
import { cardIdOf } from '../../utils/textCardGraph'
import { textCardsDirection } from '../../utils/textCardLayout'
import { useGraphViewStore } from '../../store/graphViewStore'
import { useGenerationStore } from '../../store/generationStore'
import { useToast, ConfirmDialog } from '../shared'
import { theme } from '../../theme'
import { redesignMonoLabelStyle, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import {
  unityDialogueListColumnStyle,
  unityDialogueWorkspaceColumnStyle,
} from '../../theme/unityDialogueListShell'
import { resolveGraphRouteTarget } from './graphEditorStandalone'
import { useDialogueLoader } from '../../hooks/useDialogueLoader'
import { useGraphToolbar } from '../../hooks/useGraphToolbar'
import { useDialoguePreview } from '../../hooks/useDialoguePreview'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useBatchOperations } from '../../hooks/useBatchOperations'
import { useBatchGenerateFromNodes } from '../../hooks/useBatchGenerateFromNodes'
import { BatchGenerateFromNodesModal } from './BatchGenerateFromNodesModal'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import {
  GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX,
  PANEL_COMFORT_MIN_WIDTH_PX,
} from '../../theme/responsiveChrome'
import type { UnityDialogueMetadata } from '../../types/api'
import { usageDialogueId } from '../../utils/usageDialogueId'
import { SceneLoading } from '../scene/shell/SceneLoading'

/** Marge des outils sans cadre propre dans l'inspecteur (valeurs des rangées 2e). */
const GRAPH_INSPECTOR_TOOL_PADDING = { padding: '0 18px 12px' } as const

interface GraphEditorProps {
  /**
   * `scene` : vue Graphe de l'enveloppe d'une scène (story 20.5). Le classeur, le titre,
   * la fiche et l'état d'enregistrement appartiennent à l'enveloppe ; ↶ ↷ et Actions ▾
   * vont dans `sceneViewBarSlot`.
   */
  mode?: 'embedded' | 'scene'
  routeDialogueId?: string
  onActiveDialogueDeleted?: () => void
  /** Mode `scene` : emplacement de la barre de vue où rendre ↶ ↷ et Actions ▾. */
  sceneViewBarSlot?: HTMLElement | null
  /**
   * Mode `scene` : vue active de l'enveloppe. Hors Graphe, le canvas est masqué : ses
   * raccourcis (Suppr, flèches, CTRL+J…) se taisent et l'export image disparaît d'Actions ▾.
   */
  sceneView?: 'script' | 'graphe' | 'jouer'
  /** Mode `scene` : montrer la vue Graphe (une commande d'Actions ▾ s'y ouvre). */
  onShowGraphView?: () => void
  /** Mode `scene` : la liste des scènes est à relire (titre changé, enregistrement, génération). */
  onDialogueListChanged?: () => void
  /** Mode `scene` : répliques annoncées par le classeur, pour « CHARGEMENT · n RÉPLIQUES ». */
  sceneReplyCount?: number | null
}

export function GraphEditor({
  mode = 'embedded',
  routeDialogueId,
  onActiveDialogueDeleted,
  sceneViewBarSlot = null,
  sceneView = 'graphe',
  onShowGraphView,
  onDialogueListChanged,
  sceneReplyCount = null,
}: GraphEditorProps) {
  const isScene = mode === 'scene'
  const legacyInspector = useUiLayoutStore((s) => s.legacyInspector)

  // Cartes de texte et positions de la scène (story 20.7) en scène seulement. Effet de mise en
  // page : il passe avant le chargement du dialogue, que lancent les effets ordinaires.
  useLayoutEffect(() => {
    useGraphStore.getState().setTextCardsMode(isScene)
    return () => {
      if (isScene) useGraphStore.getState().setTextCardsMode(false)
    }
  }, [isScene])
  const toast = useToast()
  const queryClient = useQueryClient()
  const contextDroppingWarning = useGenerationStore((s) => s.contextDroppingWarning)
  const setContextDroppingWarning = useGenerationStore((s) => s.setContextDroppingWarning)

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
    setSelectedDialogue,
    isLoadingDialogue,
    activeDialogueFilename,
    hasActiveDialogue,
    dialogueListRef,
  } = useDialogueLoader(toast, routeTarget, onActiveDialogueDeleted)

  // Sans bibliothèque dans la scène, c'est le classeur de l'enveloppe qui se relit.
  useEffect(() => {
    if (!isScene) return
    const ref = dialogueListRef as MutableRefObject<{ refresh: () => void } | null>
    ref.current = { refresh: () => onDialogueListChanged?.() }
    return () => {
      ref.current = null
    }
  }, [isScene, dialogueListRef, onDialogueListChanged])

  const {
    nodes,
    selectedNodeId,
    selectedNodeIds,
    validationErrors: graphValidationErrors,
    loreExplicitValidationSummary,
    isLoading: isGraphLoading,
    documentId: graphDocumentId,
  } = useGraphStore()

  const loreDialogueScopeKey = activeDialogueFilename ?? graphDocumentId ?? 'untitled'

  /**
   * 2e : l'onglet NŒUD s'ouvre en lecture ; « éditer » bascule sur le formulaire.
   * Changer de nœud ramène la lecture — on regarde d'abord, on modifie ensuite.
   * Hors scène, une demande d'édition (`nodeEditRequest` — nœud créé à la main, « Éditer »
   * du menu contextuel) ouvre le formulaire, y compris sur le nœud déjà sélectionné. En scène,
   * elle va au champ d'écriture de la carte ou du bloc (story 18.5b) : jamais au panneau.
   */
  const [nodeInspectorEditing, setNodeInspectorEditing] = useState(false)
  // Mesure du retrait de l'inspecteur (20.15) : un passage en édition compte une fois par nœud,
  // même quand la sélection et la demande d'édition déclenchent toutes deux `openNodeEditor`.
  // Seule une édition dans l'inspecteur affiché compte (posé à chaque rendu, plus bas).
  const countedEditNodeRef = useRef<string | null | undefined>(undefined)
  const inspectorShownRef = useRef(false)
  const openNodeEditor = useCallback(() => {
    const layout = useUiLayoutStore.getState()
    const editedNodeId = useGraphStore.getState().selectedNodeId
    if (inspectorShownRef.current && countedEditNodeRef.current !== editedNodeId) {
      countedEditNodeRef.current = editedNodeId
      layout.recordLegacyInspectorOpen()
    }
    layout.setInspectorTab('node')
    setNodeInspectorEditing(true)
  }, [])
  const nodeEditRequest = useGraphViewStore((s) => s.nodeEditRequest)
  // En scène, la réplique d'un nœud de dialogue s'écrit dans son champ (carte ou bloc du Script),
  // qui sert la demande ; les autres nœuds (test…) n'ont que le formulaire.
  const editRequestGoesToForm = useCallback(
    (nodeId: string) =>
      !isScene ||
      useGraphStore.getState().nodes.find((n) => n.id === nodeId)?.type !== 'dialogueNode',
    [isScene]
  )
  useEffect(() => {
    const { nodeEditRequest, clearNodeEditRequest } = useGraphViewStore.getState()
    const toForm = nodeEditRequest != null && editRequestGoesToForm(nodeEditRequest)
    if (toForm) clearNodeEditRequest()
    if (toForm && nodeEditRequest === selectedNodeId) {
      openNodeEditor()
    } else {
      countedEditNodeRef.current = undefined
      setNodeInspectorEditing(false)
    }
  }, [selectedNodeId, openNodeEditor, editRequestGoesToForm])
  // Une demande visant un autre nœud attend sa sélection : l'effet ci-dessus la traitera.
  useEffect(() => {
    if (nodeEditRequest == null || nodeEditRequest !== selectedNodeId) return
    if (!editRequestGoesToForm(nodeEditRequest)) return
    useGraphViewStore.getState().clearNodeEditRequest()
    openNodeEditor()
  }, [nodeEditRequest, selectedNodeId, openNodeEditor, editRequestGoesToForm])

  const canvasHidden = isScene && sceneView !== 'graphe'
  const savedCardsDirection = useGraphStore((s) => textCardsDirection(s.layout))
  const toolbar = useGraphToolbar(
    toast,
    activeDialogueFilename,
    isLoadingDialogue,
    canvasHidden,
    isScene ? savedCardsDirection : 'TB'
  )
  const { ref: workspaceRef, isNarrow: isWorkspaceNarrow } = useNarrowInlineSize(
    GRAPH_TOOLBAR_COMFORT_MIN_WIDTH_PX,
    { measureParentClientWidth: true }
  )
  const {
    ref: graphEditorContainerRef,
    isNarrow: isGraphEditorNarrow,
  } = useNarrowInlineSize(PANEL_COMFORT_MIN_WIDTH_PX)
  const inspectorShown = !isGraphEditorNarrow && (!isScene || legacyInspector)
  inspectorShownRef.current = inspectorShown

  const { enterDialoguePreview, exitDialoguePreview } = useDialoguePreview()
  const scenarioPlaythroughActive = useGraphViewStore((s) => s.scenarioPlaythrough.active)
  const showGraphPeek = useGraphViewStore((s) => s.scenarioPlaythrough.showGraphPeek)

  const {
    showValidationPanel,
    showQualityLlmPanel,
    showAiSlopPanel,
    showContextDroppingPanel,
    showFlowSimulationPanel,
    setShowDialoguePreviewPanel,
    showGameSystemsIntegrationPanel,
    setShowGameSystemsIntegrationPanel,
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
    showAIGenerationPanel,
    aiGenerationChoiceIndex,
    aiGenerationOutcome,
    setShowAIGenerationPanel,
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

  const handleToggleDialoguePreview = useCallback(() => {
    if (scenarioPlaythroughActive) {
      exitDialoguePreview()
      setShowDialoguePreviewPanel(false)
    } else {
      enterDialoguePreview()
      setShowDialoguePreviewPanel(true)
    }
  }, [
    scenarioPlaythroughActive,
    exitDialoguePreview,
    enterDialoguePreview,
    setShowDialoguePreviewPanel,
  ])

  useKeyboardShortcuts(
    [
      {
        key: 'p',
        handler: () => handleToggleDialoguePreview(),
        description: 'Jouer / quitter preview scénario',
        enabled: hasActiveDialogue && canEditGraph && !canvasHidden,
        preventDefault: true,
      },
    ],
    [handleToggleDialoguePreview, hasActiveDialogue, canEditGraph, canvasHidden],
  )

  const {
    selectedNodeIdsToDelete,
    handleBatchDeleteSelection,
    handleConfirmBatchDelete,
    handleCancelBatchDelete,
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

  /**
   * Onglets de l'inspecteur (écran 2e). Le contenu réutilise les panneaux existants :
   * seul leur contenant change (colonne fixe au lieu d'overlay empilable).
   */
  const selectedGraphNode = selectedNodeId
    ? nodes.find((n) => n.id === selectedNodeId) ?? null
    : null
  const selectedNodeData = (selectedGraphNode?.data ?? null) as
    | { speaker?: string; line?: string; choices?: unknown[] }
    | null

  const healthIssueCount =
    graphValidationErrors.length + (schemaValidationErrorCount ?? 0)

  // Scène : le problème d'une barre de test, jamais dessinée, est celui de la carte de sa réponse.
  const selectedNodeIssues = selectedNodeId
    ? graphValidationErrors.filter(
        (e) => e.node_id && (isScene ? cardIdOf(e.node_id, nodes) : e.node_id) === selectedNodeId
      )
    : []
  const selectedNodeErrorCount = selectedNodeIssues.filter((e) => e.severity === 'error').length
  const selectedNodeWarningCount = selectedNodeIssues.length - selectedNodeErrorCount

  const schemaValidationPanelProps = {
    isLoading: schemaValidationLoading,
    isValid: schemaValidationIsValid,
    errors: schemaValidationErrors,
    errorCount: schemaValidationErrorCount,
    warnings: schemaValidationWarnings,
    structuredErrors: schemaValidationStructuredErrors,
    onClose: handleToggleSchemaValidation,
    onIssueClick: handleSchemaIssueClick,
  }

  /** Le menu Qualités et l'export ouvrent ce résultat : sur bureau, il vit dans SANTÉ. */
  useEffect(() => {
    if (showSchemaValidationPanel && inspectorShown) {
      useUiLayoutStore.getState().setInspectorTab('health')
    }
  }, [showSchemaValidationPanel, inspectorShown])

  const inspectorTabs: GraphInspectorTabDef[] = [
    {
      id: 'node',
      label: 'Nœud',
      content: selectedGraphNode ? (
        <>
          <GraphInspectorNodeHeading
            nodeLabel={`Nœud ${selectedGraphNode.id}${
              selectedNodeData?.speaker ? ` · ${selectedNodeData.speaker}` : ''
            }`}
            line={selectedNodeData?.line}
          />
          {/* 2e : vue lecture par défaut ; « éditer » ouvre le formulaire complet,
              qui reste la seule surface d'édition du graphe. */}
          {nodeInspectorEditing ? (
            // Même gouttière que l'en-tête et la vue lecture : sinon les champs collent au bord.
            <div data-testid="graph-inspector-node-editor" style={{ padding: '0 18px 14px' }}>
              <NodeEditorPanel />
            </div>
          ) : (
            <GraphInspectorNodeSummary
              node={selectedGraphNode}
              errorCount={selectedNodeErrorCount}
              warningCount={selectedNodeWarningCount}
              onEdit={openNodeEditor}
              onShowHealth={() => useUiLayoutStore.getState().setInspectorTab('health')}
            />
          )}
        </>
      ) : (
        <GraphInspectorEmpty>
          Aucun nœud sélectionné. Clique un nœud du graphe pour voir sa réplique, ses réponses
          et son origine.
        </GraphInspectorEmpty>
      ),
    },
    {
      id: 'health',
      label: 'Santé',
      count: healthIssueCount,
      content: (
        <>
          {showSchemaValidationPanel ? (
            <div style={GRAPH_INSPECTOR_TOOL_PADDING}>
              <SchemaValidationPanel variant="inspector" isOpen {...schemaValidationPanelProps} />
            </div>
          ) : null}
          {graphValidationErrors.length > 0 || loreExplicitValidationSummary ? (
            <div style={GRAPH_INSPECTOR_TOOL_PADDING}>
              <GraphValidationPanel
                validationErrors={graphValidationErrors}
                loreExplicitSummary={loreExplicitValidationSummary}
                loreDialogueScopeKey={loreDialogueScopeKey}
                variant="inspector"
              />
            </div>
          ) : (
            <GraphInspectorEmpty>
              Aucune erreur ni contradiction détectée sur ce dialogue.
            </GraphInspectorEmpty>
          )}
        </>
      ),
    },
    {
      id: 'quality',
      label: 'Qualité',
      content: (
        <div style={GRAPH_INSPECTOR_TOOL_PADDING}>
          <GraphQualityLlmPanel variant="inspector" />
        </div>
      ),
    },
    {
      id: 'slop',
      label: 'Slop',
      content: (
        <div style={GRAPH_INSPECTOR_TOOL_PADDING}>
          <GraphAiSlopPanel variant="inspector" />
        </div>
      ),
    },
    {
      id: 'cost',
      label: 'Coût',
      content: activeDialogueFilename ? (
        <DialogueCostModal filename={activeDialogueFilename} variant="inspector" />
      ) : (
        <GraphInspectorEmpty>
          Ouvre un dialogue pour voir son coût de génération.
        </GraphInspectorEmpty>
      ),
    },
  ]

  const inspectorFooter = selectedGraphNode ? (
    <GraphInspectorPrimaryAction
      label="Générer la suite"
      shortcut="CTRL+↵"
      onClick={() => setShowAIGenerationPanel(true)}
    />
  ) : null

  const handleSelectDialogue = useCallback(
    (dialogue: UnityDialogueMetadata | null) => setSelectedDialogue(dialogue),
    [setSelectedDialogue]
  )

  return (
    <div
      data-testid="graph-editor"
      ref={graphEditorContainerRef}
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
      {/* Panneau gauche : Liste des dialogues (≤25 % ; droit prioritaire ~75 %) — caché en narrow (Story 17.7) */}
      {!isGraphEditorNarrow && !isScene && (
        <div style={{ ...unityDialogueListColumnStyle, height: '100%' }}>
          <UnityDialogueList
            ref={dialogueListRef}
            onSelectDialogue={handleSelectDialogue}
            selectedFilename={activeDialogueFilename || null}
          />
        </div>
      )}

      {/* Panneau droit : Graphe */}
      <div
        style={{
          ...unityDialogueWorkspaceColumnStyle,
          display: 'flex',
          flexDirection: 'column',
        }}
        ref={workspaceRef}
      >
        <GraphEditorHeader
          toolbar={toolbar}
          hasActiveDialogue={hasActiveDialogue}
          activeDialogueFilename={activeDialogueFilename}
          onBatchTagApply={handleBatchTagSelection}
          handleBatchValidateSelection={handleBatchValidateSelection}
          handleBatchGenerateSelection={() => void startBatchGenerate()}
          isBatchGenerating={isBatchGenerating}
          handleBatchDeleteSelection={handleBatchDeleteSelection}
          canEditGraph={canEditGraph}
          canOpenGraphActions={canOpenGraphActions}
          inspectorAvailable={inspectorShown}
          scenarioPlaythroughActive={scenarioPlaythroughActive}
          onToggleScenarioPlaythrough={handleToggleDialoguePreview}
          onToggleDialoguePreview={handleToggleDialoguePreview}
          scene={isScene ? { viewBarSlot: sceneViewBarSlot, canvasHidden, revealCanvas: onShowGraphView } : undefined}
          headerSelector={
            isGraphEditorNarrow && !isScene ? (
              <DialogueCombobox
                ref={dialogueListRef}
                selectedFilename={activeDialogueFilename || null}
                onSelect={handleSelectDialogue}
              />
            ) : undefined
          }
        />

        {!isScene && <SceneSheetBar />}

        <GraphContextBreadcrumb />

        {toolbar.lastExportDownload && (
          <ExportDownloadBanner
            exportDownload={toolbar.lastExportDownload}
            isDownloading={toolbar.isExportDownloading}
            onDownload={toolbar.handleDownloadLastExport}
            onDismiss={toolbar.dismissExportDownload}
          />
        )}

        <BatchExportProgressBanner />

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
        {isScene && (isLoadingDialogue || isGraphLoading) ? (
          /* Scène : même chargement que le Script, en filets (board `Etats` 05, story 20.10). */
          <SceneLoading replyCount={sceneReplyCount} />
        ) : !hasActiveDialogue && nodes.length === 0 ? (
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
              Sélectionnez un dialogue Unity dans
              la liste à gauche pour le visualiser et l'éditer sous forme de graphe.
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
            {isLoadingDialogue || isGraphLoading ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  height: '100%',
                  color: theme.text.secondary,
                }}
              >
                Chargement du graphe...
              </div>
            ) : (
              <>
                {/* Écran 2e : le canvas partage la rangée avec l'inspecteur fixe ;
                    plus aucun panneau consultatif ne recouvre le graphe. */}
                <div style={{ flex: 1, minHeight: 0, display: 'flex', minWidth: 0 }}>
                <div
                  data-testid="graph-canvas"
                  style={{
                    flex: 1,
                    minHeight: 0,
                    minWidth: 0,
                    overflow: 'hidden',
                    position: 'relative',
                    visibility:
                      scenarioPlaythroughActive && !showGraphPeek ? 'hidden' : 'visible',
                  }}
                >
                {toolbar.showSearchBar && !isWorkspaceNarrow && (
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
                  <JournalRecoveryBanner />
                </div>
                {inspectorShown && (
                  <GraphInspector tabs={inspectorTabs} footer={inspectorFooter} />
                )}
                </div>
                  {showGameSystemsIntegrationPanel ? (
                    <GameSystemsIntegrationPanel
                      onClose={() => setShowGameSystemsIntegrationPanel(false)}
                    />
                  ) : null}
              </>
            )}
            {/* Validation, qualité, slop et coût vivent dans l'inspecteur (onglets SANTÉ /
                QUALITÉ / SLOP / COÛT) — voir `inspectorTabs` plus haut. Sans inspecteur (colonne
                étroite, scène depuis 20.9 lot C), ils s'ouvrent en panneaux flottants. */}
            {!inspectorShown && showValidationOverlay && (
              <GraphValidationPanel
                validationErrors={graphValidationErrors}
                loreExplicitSummary={loreExplicitValidationSummary}
                loreDialogueScopeKey={loreDialogueScopeKey}
                onClose={() => toolbar.setShowValidationPanel(false)}
              />
            )}
            {!inspectorShown && showQualityLlmPanel && (
              <GraphQualityLlmPanel
                onClose={() => toolbar.setShowQualityLlmPanel(false)}
              />
            )}
            {!inspectorShown && showAiSlopPanel && (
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
              isOpen={!inspectorShown && showSchemaValidationPanel}
              {...schemaValidationPanelProps}
            />
            {!inspectorShown && showCostBreakdown && activeDialogueFilename && (
              <DialogueCostModal
                filename={activeDialogueFilename}
                onClose={() => setShowCostBreakdown(false)}
              />
            )}
            {showAIGenerationPanel && (
              <div
                style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(0, 0, 0, 0.7)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 2000,
                }}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setShowAIGenerationPanel(false)
                }}
              >
                <div
                  style={{
                    width: '90%',
                    maxWidth: '600px',
                    maxHeight: '90vh',
                    backgroundColor: theme.background.panel,
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <AIGenerationPanel
                    // Remonté par nœud : le choix ciblé et le mode ne suivent pas la sélection.
                    key={`${selectedNodeId ?? 'none'}:${aiGenerationChoiceIndex ?? ''}:${aiGenerationOutcome ?? ''}`}
                    parentNodeId={selectedNodeId}
                    initialChoiceIndex={aiGenerationChoiceIndex}
                    initialOutcome={aiGenerationOutcome}
                    onClose={() => setShowAIGenerationPanel(false)}
                    onGenerated={() => {
                      dialogueListRef.current?.refresh()
                      if (activeDialogueFilename) {
                        queryClient.invalidateQueries({
                          queryKey: ['dialogue-costs', usageDialogueId(activeDialogueFilename)],
                        })
                      }
                      queryClient.invalidateQueries({ queryKey: ['all-dialogues-costs'] })
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {showExportFormatDialog && (
        <GraphExportFormatDialog
          onExportPNG={handleExportPNG}
          onExportSVG={handleExportSVG}
          onClose={() => setShowExportFormatDialog(false)}
        />
      )}

      <DeleteNodeConfirmModal />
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
      <ConfirmDialog
        isOpen={selectedNodeIdsToDelete != null && selectedNodeIdsToDelete.length > 0}
        title={
          selectedNodeIdsToDelete?.length === 1
            ? 'Supprimer le nœud sélectionné'
            : 'Supprimer les nœuds sélectionnés'
        }
        message={
          selectedNodeIdsToDelete?.length === 1
            ? 'Supprimer ce nœud ?'
            : `Supprimer ${selectedNodeIdsToDelete?.length ?? 0} nœuds ?`
        }
        confirmLabel="Supprimer"
        cancelLabel="Annuler"
        onConfirm={handleConfirmBatchDelete}
        onCancel={handleCancelBatchDelete}
        variant="danger"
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
      {scenarioPlaythroughActive ? (
        <ScenarioPlaythroughOverlay
          dialogueTitle={activeDialogueFilename ?? 'Dialogue'}
          onExit={() => setShowDialoguePreviewPanel(false)}
        />
      ) : null}
    </div>
  )
}

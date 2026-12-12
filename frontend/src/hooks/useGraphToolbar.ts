/**
 * État de l'interface de la barre d'outils du graphe : dropdowns, export, layout, raccourcis.
 * Extrait de GraphEditor pour isoler l'UI tooling du rendu principal.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import type { RefObject } from 'react'
import type { ReactFlowInstance } from 'reactflow'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { exportGraphToPNG, exportGraphToSVG } from '../utils/graphExport'
import { useKeyboardShortcuts, type KeyboardShortcut } from './useKeyboardShortcuts'
import { GRAPH_SHORTCUT_KEYS } from '../components/graph/graphToolbarConstants'
import { getErrorMessage } from '../types/errors'
import type { UseToastFn } from '../components/shared'
import type { GraphLayoutSpacingMode } from '../store/types/graphState'
import type { TestOutcomeHandle } from '../utils/graphEdgeBuilders'
import { useAIPanelDraftStore } from '../store/aiPanelDraftStore'
import { openDialogueId } from '../store/utils/dialogueOrigin'
import * as graphAPI from '../api/graph'
import { buildGraphSchemaApiPayload } from '../utils/buildGraphApiPayload'
import {
  buildUnityNodeIndexToIdMap,
  resolveGraphNodeIdFromUnityPath,
} from '../utils/unityNodeIndexMap'
import { useUnityExport } from './useUnityExport'
import { useUnityExportDownload } from './useUnityExportDownload'
import { useUnityExportPreview } from './useUnityExportPreview'
import type { LastExportDownload } from './useUnityExportDownload'
import type { SchemaValidationIssue, ExportPreviewResponse } from '../types/graph'
import type { BatchExportPreviewResponse } from '../types/api'
import type { ExportPreviewModalMode } from '../components/unityDialogues/ExportPreviewModal'

export interface UseGraphToolbarReturn {
  showAutoLayoutDropdown: boolean
  setShowAutoLayoutDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showActionsDropdown: boolean
  setShowActionsDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showValidationToolsDropdown: boolean
  setShowValidationToolsDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showAIGenerationPanel: boolean
  /** Réponse déjà choisie dans le panneau de génération, tant qu'il reste ouvert. */
  aiGenerationChoiceIndex: number | null
  /** Issue seule à écrire de cette réponse ; null : toutes les issues vides. */
  aiGenerationOutcome: TestOutcomeHandle | null
  setShowAIGenerationPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showExportFormatDialog: boolean
  setShowExportFormatDialog: (v: boolean | ((prev: boolean) => boolean)) => void
  showValidationPanel: boolean
  setShowValidationPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showQualityLlmPanel: boolean
  setShowQualityLlmPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showAiSlopPanel: boolean
  setShowAiSlopPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showContextDroppingPanel: boolean
  setShowContextDroppingPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showFlowSimulationPanel: boolean
  setShowFlowSimulationPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  /** Story 9.4 — panneau preview scénario (variables / historique). */
  showGameSystemsIntegrationPanel: boolean
  setShowGameSystemsIntegrationPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  showSchemaValidationPanel: boolean
  schemaValidationLoading: boolean
  schemaValidationIsValid: boolean
  schemaValidationErrors: string[]
  schemaValidationErrorCount: number
  schemaValidationWarnings: SchemaValidationIssue[]
  schemaValidationStructuredErrors: SchemaValidationIssue[]
  handleToggleSchemaValidation: () => void
  handleSchemaIssueClick: (issue: SchemaValidationIssue) => void
  showCostBreakdown: boolean
  setShowCostBreakdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showShortcutsTooltip: boolean
  setShowShortcutsTooltip: (v: boolean | ((prev: boolean) => boolean)) => void
  showSearchBar: boolean
  setShowSearchBar: (v: boolean | ((prev: boolean) => boolean)) => void
  showJumpToNodeModal: boolean
  setShowJumpToNodeModal: (v: boolean | ((prev: boolean) => boolean)) => void
  showFiltersPanel: boolean
  setShowFiltersPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  layoutDirection: 'TB' | 'LR' | 'BT' | 'RL'
  layoutSpacingMode: GraphLayoutSpacingMode
  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => void
  autoLayoutDropdownRef: RefObject<HTMLDivElement>
  actionsDropdownRef: RefObject<HTMLDivElement>
  actionsDropdownBtnRef: RefObject<HTMLButtonElement>
  validationToolsDropdownRef: RefObject<HTMLDivElement>
  canvasWrapperRef: RefObject<HTMLDivElement>
  reactFlowInstance: ReactFlowInstance | null
  handleAutoLayout: (direction?: 'TB' | 'LR' | 'BT' | 'RL') => Promise<void>
  handleOpenExportDialog: () => void
  handleExportPNG: () => Promise<void>
  handleExportSVG: () => Promise<void>
  handleExportUnity: () => Promise<void>
  handlePreviewExport: () => Promise<void>
  previewOpen: boolean
  previewMode: ExportPreviewModalMode
  previewLoading: boolean
  previewError: string | null
  singlePreview: ExportPreviewResponse | null
  batchPreview: BatchExportPreviewResponse | null
  isExportingFromPreview: boolean
  handleExportFromPreview: () => Promise<void>
  closePreview: () => void
  undo: () => void
  redo: () => void
  canUndoNow: boolean
  canRedoNow: boolean
  lastExportDownload: LastExportDownload | null
  isExportDownloading: boolean
  handleDownloadLastExport: () => void
  dismissExportDownload: () => void
}

/**
 * CTRL+Z, CTRL+Y et CTRL+MAJ+Z du graphe : le seul point qui applique l'undo du store, aussi
 * depuis un champ `data-store-undo` (story 18.4).
 */
export function graphUndoRedoShortcuts(isLoadingDialogue: boolean): KeyboardShortcut[] {
  const store = useGraphStore.getState
  const canUndo = () => !isLoadingDialogue && store().canUndo()
  const canRedo = () => !isLoadingDialogue && store().canRedo()
  return [
    {
      key: 'ctrl+z',
      handler: (e) => {
        e.preventDefault()
        if (canUndo()) store().undo()
      },
      description: 'Annuler (undo)',
      enabled: canUndo,
    },
    {
      key: 'ctrl+y',
      handler: (e) => {
        e.preventDefault()
        if (canRedo()) store().redo()
      },
      description: 'Refaire (redo)',
      enabled: canRedo,
    },
    {
      key: 'ctrl+shift+z',
      handler: (e) => {
        e.preventDefault()
        if (canRedo()) store().redo()
      },
      description: 'Refaire (redo)',
      enabled: canRedo,
    },
  ]
}

const UNDO_REDO_KEYS = new Set(graphUndoRedoShortcuts(false).map((shortcut) => shortcut.key))

/**
 * Canvas masqué (vue Script d'une scène) : ses raccourcis se taisent, Suppr compris ; seuls
 * CTRL+Z / CTRL+Y restent, ils portent sur le document que le Script affiche aussi.
 */
function silencedWhen(hidden: boolean, shortcuts: KeyboardShortcut[]): KeyboardShortcut[] {
  if (!hidden) return shortcuts
  return shortcuts.map((shortcut) => (UNDO_REDO_KEYS.has(shortcut.key) ? shortcut : { ...shortcut, enabled: false }))
}

/** Même dialogue, que l'un soit nommé par son fichier (`x.json`) et l'autre par son id. */
function sameDialogue(filename: string, dialogueId: string): boolean {
  const strip = (value: string) => value.replace(/\.json$/i, '')
  return strip(filename) === strip(dialogueId)
}

export function useGraphToolbar(
  toast: UseToastFn,
  activeDialogueFilename: string | null,
  isLoadingDialogue: boolean,
  canvasHidden = false,
  /**
   * Direction que « Disposer ▾ » montre choisie : en scène, celle enregistrée avec les cartes
   * (`nodesLRDirection`), suivie quand un autre dialogue s'ouvre.
   */
  initialLayoutDirection: 'TB' | 'LR' = 'TB',
): UseGraphToolbarReturn {
  const [showAutoLayoutDropdown, setShowAutoLayoutDropdown] = useState(false)
  const [showActionsDropdown, setShowActionsDropdown] = useState(false)
  const [showValidationToolsDropdown, setShowValidationToolsDropdown] = useState(false)
  const [showAIGenerationPanel, setShowAIGenerationPanel] = useState(false)
  const [aiGenerationChoiceIndex, setAIGenerationChoiceIndex] = useState<number | null>(null)
  const [aiGenerationOutcome, setAIGenerationOutcome] = useState<TestOutcomeHandle | null>(null)
  useEffect(() => {
    if (showAIGenerationPanel) return
    setAIGenerationChoiceIndex(null)
    setAIGenerationOutcome(null)
  }, [showAIGenerationPanel])
  const [showExportFormatDialog, setShowExportFormatDialog] = useState(false)
  const [showValidationPanel, setShowValidationPanel] = useState(false)
  const [showQualityLlmPanel, setShowQualityLlmPanel] = useState(false)
  const [showAiSlopPanel, setShowAiSlopPanel] = useState(false)
  const [showContextDroppingPanel, setShowContextDroppingPanel] = useState(false)
  const [showFlowSimulationPanel, setShowFlowSimulationPanel] = useState(false)
  const [showGameSystemsIntegrationPanel, setShowGameSystemsIntegrationPanel] = useState(false)
  const [showSchemaValidationPanel, setShowSchemaValidationPanel] = useState(false)
  const [schemaValidationLoading, setSchemaValidationLoading] = useState(false)
  const [schemaValidationIsValid, setSchemaValidationIsValid] = useState(false)
  const [schemaValidationErrors, setSchemaValidationErrors] = useState<string[]>([])
  const [schemaValidationErrorCount, setSchemaValidationErrorCount] = useState(0)
  const [schemaValidationWarnings, setSchemaValidationWarnings] = useState<SchemaValidationIssue[]>([])
  const [schemaValidationStructuredErrors, setSchemaValidationStructuredErrors] = useState<
    SchemaValidationIssue[]
  >([])
  const [showCostBreakdown, setShowCostBreakdown] = useState(false)
  const [showShortcutsTooltip, setShowShortcutsTooltip] = useState(false)
  const [showSearchBar, setShowSearchBar] = useState(false)
  const [showJumpToNodeModal, setShowJumpToNodeModal] = useState(false)
  const [showFiltersPanel, setShowFiltersPanel] = useState(false)
  const [layoutDirection, setLayoutDirection] = useState<'TB' | 'LR' | 'BT' | 'RL'>(initialLayoutDirection)
  const [followedDirection, setFollowedDirection] = useState(initialLayoutDirection)
  if (followedDirection !== initialLayoutDirection) {
    setFollowedDirection(initialLayoutDirection)
    setLayoutDirection(initialLayoutDirection)
  }
  const autoLayoutDropdownRef = useRef<HTMLDivElement>(null)
  const actionsDropdownRef = useRef<HTMLDivElement>(null)
  const actionsDropdownBtnRef = useRef<HTMLButtonElement>(null)
  const validationToolsDropdownRef = useRef<HTMLDivElement>(null)
  const canvasWrapperRef = useRef<HTMLDivElement>(null)

  const reactFlowInstance = useGraphViewStore((s) => s.reactFlowInstance)

  const {
    selectedNodeId,
    setSelectedNode,
    setShowDeleteNodeConfirm,
    setHighlightedNodes,
    applyAutoLayout,
    layoutSpacingMode,
    setLayoutSpacingMode,
    undo,
    redo,
    canUndo,
    canRedo,
    isLoading: isGraphLoading,
  } = useGraphStore()

  const aiGenerationNodeId = useGraphViewStore((s) => s.aiGenerationNodeId)
  useEffect(() => {
    if (!aiGenerationNodeId) return
    setAIGenerationChoiceIndex(useGraphViewStore.getState().aiGenerationChoiceIndex)
    setAIGenerationOutcome(useGraphViewStore.getState().aiGenerationOutcome)
    useGraphViewStore.getState().closeAIGeneration()
    setSelectedNode(aiGenerationNodeId)
    setShowAIGenerationPanel(true)
  }, [aiGenerationNodeId, setSelectedNode])

  // Brouillon du panneau IA (story 20.27 lot C) : panneau ouvert quand la scène a été quittée,
  // rouvert sur la même cible au retour, une fois le dialogue chargé.
  const dialogueKey = useGraphStore((s) => openDialogueId(s))
  const nodeCount = useGraphStore((s) => s.nodes.length)
  const restoredDraftRef = useRef<string | null>(null)
  useEffect(() => {
    if (!dialogueKey || restoredDraftRef.current === dialogueKey) return
    if (isGraphLoading || isLoadingDialogue) return
    // Au montage, le store peut encore porter la scène quittée : attendre celle demandée.
    if (activeDialogueFilename && !sameDialogue(activeDialogueFilename, dialogueKey)) return
    const draft = useAIPanelDraftStore.getState().drafts[dialogueKey]
    restoredDraftRef.current = dialogueKey
    if (!draft?.open) return
    if (!useGraphStore.getState().nodes.some((n) => n.id === draft.nodeId)) {
      // Réplique supprimée depuis : le panneau ne se rouvrira plus sur elle.
      useAIPanelDraftStore.getState().setDraftOpen(dialogueKey, false)
      return
    }
    setAIGenerationChoiceIndex(draft.choiceIndex)
    setAIGenerationOutcome(draft.outcome)
    setSelectedNode(draft.nodeId)
    setShowAIGenerationPanel(true)
  }, [dialogueKey, nodeCount, isGraphLoading, isLoadingDialogue, activeDialogueFilename, setSelectedNode])

  // Seule une fermeture vue ici compte : quitter la scène démonte le hook panneau ouvert.
  const aiPanelWasShownRef = useRef(false)
  useEffect(() => {
    const dialogueId = openDialogueId(useGraphStore.getState())
    const nodeId = useGraphStore.getState().selectedNodeId
    if (showAIGenerationPanel && dialogueId && nodeId) {
      useAIPanelDraftStore.getState().markDraftOpen(dialogueId, {
        nodeId,
        choiceIndex: aiGenerationChoiceIndex,
        outcome: aiGenerationChoiceIndex === null ? null : aiGenerationOutcome,
      })
    } else if (!showAIGenerationPanel && aiPanelWasShownRef.current && dialogueId) {
      useAIPanelDraftStore.getState().setDraftOpen(dialogueId, false)
    }
    aiPanelWasShownRef.current = showAIGenerationPanel
  }, [showAIGenerationPanel, aiGenerationChoiceIndex, aiGenerationOutcome])

  useEffect(() => {
    if (!showAutoLayoutDropdown) return
    const el = autoLayoutDropdownRef.current
    const onOutside = (e: MouseEvent) => {
      if (el && !el.contains(e.target as Node)) setShowAutoLayoutDropdown(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [showAutoLayoutDropdown])

  useEffect(() => {
    if (!showActionsDropdown) return
    const el = actionsDropdownRef.current
    const onOutside = (e: MouseEvent) => {
      if (el && !el.contains(e.target as Node)) setShowActionsDropdown(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [showActionsDropdown])

  useEffect(() => {
    if (!showValidationToolsDropdown) return
    const el = validationToolsDropdownRef.current
    const onOutside = (e: MouseEvent) => {
      if (el && !el.contains(e.target as Node)) setShowValidationToolsDropdown(false)
    }
    document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [showValidationToolsDropdown])

  const handleAutoLayout = useCallback(
    async (direction?: 'TB' | 'LR' | 'BT' | 'RL') => {
      const dir = direction ?? layoutDirection
      try {
        await applyAutoLayout('dagre', dir)
        setLayoutDirection(dir)
        toast('Layout appliqué', 'success', 2000)
      } catch (err) {
        toast(`Erreur lors de l'auto-layout: ${getErrorMessage(err)}`, 'error')
      }
    },
    [applyAutoLayout, layoutDirection, toast]
  )

  const handleOpenExportDialog = useCallback(() => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast('Aucun dialogue sélectionné', 'warning')
      return
    }
    setShowExportFormatDialog(true)
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const handleExportPNG = useCallback(async () => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast('Aucun dialogue sélectionné', 'warning')
      return
    }
    try {
      setShowExportFormatDialog(false)
      const filename = activeDialogueFilename.replace(/\.json$/i, '')
      await exportGraphToPNG(reactFlowInstance, filename, 1.0)
      toast('Export PNG réussi', 'success', 2000)
    } catch (err) {
      toast(`Erreur lors de l'export PNG: ${getErrorMessage(err)}`, 'error')
    }
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const handleExportSVG = useCallback(async () => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast('Aucun dialogue sélectionné', 'warning')
      return
    }
    try {
      setShowExportFormatDialog(false)
      const filename = activeDialogueFilename.replace(/\.json$/i, '')
      await exportGraphToSVG(reactFlowInstance, filename)
      toast('Export SVG réussi', 'success', 2000)
    } catch (err) {
      toast(`Erreur lors de l'export SVG: ${getErrorMessage(err)}`, 'error')
    }
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const PAN_DELTA = 50

  useKeyboardShortcuts(
    silencedWhen(canvasHidden, [
      {
        key: GRAPH_SHORTCUT_KEYS.aiGeneration,
        handler: (e) => {
          e.preventDefault()
          if (selectedNodeId && !isGraphLoading && !isLoadingDialogue && activeDialogueFilename) {
            setShowAIGenerationPanel(true)
          }
        },
        description: "Générer un nœud avec l'IA",
        enabled: !!selectedNodeId && !isGraphLoading && !isLoadingDialogue && !!activeDialogueFilename,
      },
      {
        key: GRAPH_SHORTCUT_KEYS.jumpToNode,
        handler: (e) => {
          e.preventDefault()
          setShowJumpToNodeModal(true)
        },
        description: 'Aller à un nœud (Jump to Node)',
        enabled: true,
      },
      {
        key: 'delete',
        handler: (e) => {
          e.preventDefault()
          const currentSelectedNodeId = useGraphStore.getState().selectedNodeId
          if (currentSelectedNodeId) {
            setShowDeleteNodeConfirm(true)
          }
        },
        description: 'Supprimer le nœud sélectionné',
        enabled: () => !!useGraphStore.getState().selectedNodeId,
      },
      {
        key: GRAPH_SHORTCUT_KEYS.search,
        handler: (e) => {
          e.preventDefault()
          setShowSearchBar((v) => {
            if (v) setHighlightedNodes([])
            return !v
          })
        },
        description: 'Ouvrir / fermer la recherche dans le graphe',
        enabled: true,
      },
      {
        key: GRAPH_SHORTCUT_KEYS.filters,
        handler: (e) => {
          e.preventDefault()
          setShowFiltersPanel((v) => !v)
        },
        description: 'Ouvrir / fermer le panneau filtres du graphe',
        enabled: true,
      },
      ...graphUndoRedoShortcuts(isLoadingDialogue),
      {
        key: GRAPH_SHORTCUT_KEYS.fitView,
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) reactFlowInstance.fitView({ padding: 0.2, duration: 200 })
        },
        description: 'Fit View (tout le graphe visible)',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'arrowup',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, y: vp.y + PAN_DELTA })
          }
        },
        description: 'Pan graphe vers le haut',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'arrowdown',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, y: vp.y - PAN_DELTA })
          }
        },
        description: 'Pan graphe vers le bas',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'arrowleft',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, x: vp.x + PAN_DELTA })
          }
        },
        description: 'Pan graphe vers la gauche',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'arrowright',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, x: vp.x - PAN_DELTA })
          }
        },
        description: 'Pan graphe vers la droite',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'w',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, y: vp.y + PAN_DELTA })
          }
        },
        description: 'Pan graphe vers le haut (WASD)',
        enabled: !!reactFlowInstance,
      },
      {
        key: 's',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, y: vp.y - PAN_DELTA })
          }
        },
        description: 'Pan graphe vers le bas (WASD)',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'a',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, x: vp.x + PAN_DELTA })
          }
        },
        description: 'Pan graphe vers la gauche (WASD)',
        enabled: !!reactFlowInstance,
      },
      {
        key: 'd',
        handler: (e) => {
          e.preventDefault()
          if (reactFlowInstance) {
            const vp = reactFlowInstance.getViewport()
            reactFlowInstance.setViewport({ ...vp, x: vp.x - PAN_DELTA })
          }
        },
        description: 'Pan graphe vers la droite (WASD)',
        enabled: !!reactFlowInstance,
      },
    ]),
    [
      canvasHidden,
      activeDialogueFilename,
      selectedNodeId,
      isGraphLoading,
      isLoadingDialogue,
      setShowDeleteNodeConfirm,
      setHighlightedNodes,
      reactFlowInstance,
    ]
  )

  const handleToggleSchemaValidation = useCallback(async () => {
    if (showSchemaValidationPanel) {
      setShowSchemaValidationPanel(false)
      return
    }
    setShowSchemaValidationPanel(true)
    setSchemaValidationLoading(true)
    try {
      const { nodes, edges, dialogueFlagBindings } = useGraphStore.getState()
      const payload = buildGraphSchemaApiPayload(nodes, edges, dialogueFlagBindings)
      const res = await graphAPI.validateSchema(payload)
      setSchemaValidationIsValid(res.is_valid)
      setSchemaValidationErrors(res.errors)
      setSchemaValidationErrorCount(res.error_count)
      setSchemaValidationWarnings(res.warnings ?? [])
      setSchemaValidationStructuredErrors(res.structured_errors ?? [])
    } catch (err) {
      setSchemaValidationErrors([getErrorMessage(err)])
      setSchemaValidationErrorCount(1)
      setSchemaValidationIsValid(false)
      setSchemaValidationWarnings([])
      setSchemaValidationStructuredErrors([])
    } finally {
      setSchemaValidationLoading(false)
    }
  }, [showSchemaValidationPanel])

  const exportDownload = useUnityExportDownload()

  const { handleExportUnity } = useUnityExport(toast, {
    setShowSchemaValidationPanel,
    setSchemaValidationLoading,
    setSchemaValidationIsValid,
    setSchemaValidationErrors,
    setSchemaValidationErrorCount,
    setSchemaValidationWarnings,
    setSchemaValidationStructuredErrors,
  }, exportDownload)

  const exportPreview = useUnityExportPreview(toast, {
    setShowSchemaValidationPanel,
    setSchemaValidationLoading,
    setSchemaValidationIsValid,
    setSchemaValidationErrors,
    setSchemaValidationErrorCount,
    setSchemaValidationWarnings,
    setSchemaValidationStructuredErrors,
  }, exportDownload)

  const handleSchemaIssueClick = useCallback((issue: SchemaValidationIssue) => {
    if (issue.node_id) {
      useGraphViewStore.getState().focusNode(issue.node_id)
      return
    }
    const { nodes } = useGraphStore.getState()
    const unityIndexMap = buildUnityNodeIndexToIdMap(nodes)
    const graphNodeId = resolveGraphNodeIdFromUnityPath(issue.path, unityIndexMap)
    if (graphNodeId) {
      useGraphViewStore.getState().focusNode(graphNodeId)
      return
    }
    const legacyMatch = /\[nodes\.(\d+)/.exec(issue.message)
    if (!legacyMatch) return
    const legacyId = unityIndexMap.get(parseInt(legacyMatch[1], 10))
    if (legacyId) {
      useGraphViewStore.getState().focusNode(legacyId)
    }
  }, [])

  const canUndoNow = canUndo()
  const canRedoNow = canRedo()

  return {
    showAutoLayoutDropdown,
    setShowAutoLayoutDropdown,
    showActionsDropdown,
    setShowActionsDropdown,
    showValidationToolsDropdown,
    setShowValidationToolsDropdown,
    showAIGenerationPanel,
    aiGenerationChoiceIndex,
    aiGenerationOutcome,
    setShowAIGenerationPanel,
    showExportFormatDialog,
    setShowExportFormatDialog,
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
    showShortcutsTooltip,
    setShowShortcutsTooltip,
    showSearchBar,
    setShowSearchBar,
    showJumpToNodeModal,
    setShowJumpToNodeModal,
    showFiltersPanel,
    setShowFiltersPanel,
    layoutDirection,
    layoutSpacingMode,
    setLayoutSpacingMode,
    autoLayoutDropdownRef,
    actionsDropdownRef,
    actionsDropdownBtnRef,
    validationToolsDropdownRef,
    canvasWrapperRef,
    reactFlowInstance,
    handleAutoLayout,
    handleOpenExportDialog,
    handleExportPNG,
    handleExportSVG,
    handleExportUnity,
    handlePreviewExport: exportPreview.handlePreviewExport,
    previewOpen: exportPreview.previewOpen,
    previewMode: exportPreview.previewMode,
    previewLoading: exportPreview.previewLoading,
    previewError: exportPreview.previewError,
    singlePreview: exportPreview.singlePreview,
    batchPreview: exportPreview.batchPreview,
    isExportingFromPreview: exportPreview.isExportingFromPreview,
    handleExportFromPreview: exportPreview.handleExportFromPreview,
    closePreview: exportPreview.closePreview,
    undo,
    redo,
    canUndoNow,
    canRedoNow,
    lastExportDownload: exportDownload.lastExportDownload,
    isExportDownloading: exportDownload.isDownloading,
    handleDownloadLastExport: exportDownload.handleDownloadLastExport,
    dismissExportDownload: exportDownload.dismissDownload,
  }
}

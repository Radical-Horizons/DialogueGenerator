/**
 * État de l'interface de la barre d'outils du graphe : dropdowns, export, layout, raccourcis.
 * Extrait de GraphEditor pour isoler l'UI tooling du rendu principal.
 */
import { useState, useRef, useEffect, useCallback } from 'react'
import type { RefObject } from 'react'
import type { ReactFlowInstance } from 'reactflow'
import { useShallow } from 'zustand/react/shallow'
import { useGraphStore } from '../store/graphStore'
import { useGraphViewStore } from '../store/graphViewStore'
import { isSceneReadOnly } from '../store/utils/sceneAccess'
import { useScenePhone } from './useSceneBinderLayout'
import { useSceneReadOnly } from './useSceneReadOnly'
import { frameWholeGraph } from '../utils/frameWholeGraph'
import { exportGraphToPNG, exportGraphToSVG } from '../utils/graphExport'
import { useKeyboardShortcuts, type KeyboardShortcut } from './useKeyboardShortcuts'
import { GRAPH_SHORTCUT_KEYS } from '../utils/graphShortcutKeys'
import type { UseToastFn } from '../store/toastStore'
import type { GraphLayoutSpacingMode, TextCardLayoutDirection } from '../utils/textCardLayout'
import { validateSavedDialogue } from '../store/utils/savedDialogueRender'
import { useSchemaValidationPanel, type SchemaValidationPanelState } from './useSchemaValidationPanel'
import { useUnityExport } from './useUnityExport'
import { focusIsInModal } from '../utils/returnFocus'
import { useUnityExportDownload } from './useUnityExportDownload'
import { canCancelOutsideStack, cancelOutsideStack, dismissSpentUndoToast, removeNodesWithUndoToast } from './useNodeRemovalToast'
import type { LastExportDownload } from './useUnityExportDownload'
import type { ExportPreviewResponse } from '../types/graph'

const IMAGE_EXPORT_FAILED_MESSAGE = 'Image non exportée. Réessayer.'
const GRAPH_NOT_READY_MESSAGE = "Image non exportée : le graphe n'est pas encore affiché. Réessayer."

export interface UseGraphToolbarReturn {
  showAutoLayoutDropdown: boolean
  setShowAutoLayoutDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showActionsDropdown: boolean
  setShowActionsDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
  showValidationToolsDropdown: boolean
  setShowValidationToolsDropdown: (v: boolean | ((prev: boolean) => boolean)) => void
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
  showGameSystemsIntegrationPanel: boolean
  setShowGameSystemsIntegrationPanel: (v: boolean | ((prev: boolean) => boolean)) => void
  /** Fenêtre « Règles de contexte » d'Actions ▾ (story 20.15), même éditeur que le tiroir Contexte. */
  showContextRulesModal: boolean
  setShowContextRulesModal: (v: boolean | ((prev: boolean) => boolean)) => void
  schemaValidation: SchemaValidationPanelState
  handleToggleSchemaValidation: () => void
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
  layoutDirection: TextCardLayoutDirection
  layoutSpacingMode: GraphLayoutSpacingMode
  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => void
  autoLayoutDropdownRef: RefObject<HTMLDivElement>
  actionsDropdownRef: RefObject<HTMLDivElement>
  validationToolsDropdownRef: RefObject<HTMLDivElement>
  reactFlowInstance: ReactFlowInstance | null
  handleAutoLayout: (direction: TextCardLayoutDirection) => void
  handleOpenExportDialog: () => void
  handleExportPNG: () => Promise<void>
  handleExportSVG: () => Promise<void>
  handleExportUnity: () => Promise<void>
  handlePreviewExport: () => Promise<void>
  exportPreview: ExportPreviewResponse | null
  handleExportFromPreview: () => void
  closePreview: () => void
  undo: () => void
  redo: () => void
  lastExportDownload: LastExportDownload | null
  isExportDownloading: boolean
  handleDownloadLastExport: () => void
  dismissExportDownload: () => void
}

/** CTRL+Z et la flèche « Annuler » : une option tout juste rejetée d'abord, sinon la pile. */
function undoLastGesture(): void {
  if (cancelOutsideStack()) return
  useGraphStore.getState().undo()
  dismissSpentUndoToast()
}

/**
 * CTRL+Z, CTRL+Y et CTRL+MAJ+Z du graphe : le seul point qui applique l'undo du store, aussi
 * depuis un champ `data-store-undo` (story 18.4).
 */
export function graphUndoRedoShortcuts(isLoadingDialogue: boolean): KeyboardShortcut[] {
  const store = useGraphStore.getState
  const canUndo = () =>
    !isLoadingDialogue && !isSceneReadOnly(store()) && (canCancelOutsideStack() || store().canUndo())
  const canRedo = () => !isLoadingDialogue && !isSceneReadOnly(store()) && store().canRedo()
  return [
    {
      key: 'ctrl+z',
      handler: (e) => {
        e.preventDefault()
        if (canUndo()) undoLastGesture()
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

export function useGraphToolbar(
  toast: UseToastFn,
  activeDialogueFilename: string | null,
  isLoadingDialogue: boolean,
  canvasHidden: boolean,
  /**
   * Direction que « Disposer ▾ » montre choisie : celle enregistrée avec les cartes
   * (`nodesLRDirection`), donc celle du dialogue ouvert.
   */
  layoutDirection: TextCardLayoutDirection,
): UseGraphToolbarReturn {
  const [showAutoLayoutDropdown, setShowAutoLayoutDropdown] = useState(false)
  const [showActionsDropdown, setShowActionsDropdown] = useState(false)
  const [showValidationToolsDropdown, setShowValidationToolsDropdown] = useState(false)
  const [showExportFormatDialog, setShowExportFormatDialog] = useState(false)
  const [showValidationPanel, setShowValidationPanel] = useState(false)
  const [showQualityLlmPanel, setShowQualityLlmPanel] = useState(false)
  const [showAiSlopPanel, setShowAiSlopPanel] = useState(false)
  const [showContextDroppingPanel, setShowContextDroppingPanel] = useState(false)
  const [showFlowSimulationPanel, setShowFlowSimulationPanel] = useState(false)
  const [showGameSystemsIntegrationPanel, setShowGameSystemsIntegrationPanel] = useState(false)
  const [showContextRulesModal, setShowContextRulesModal] = useState(false)
  const schemaValidation = useSchemaValidationPanel(activeDialogueFilename)
  const [showCostBreakdown, setShowCostBreakdown] = useState(false)
  const [showShortcutsTooltip, setShowShortcutsTooltip] = useState(false)
  const [showSearchBar, setShowSearchBar] = useState(false)
  const [showJumpToNodeModal, setShowJumpToNodeModal] = useState(false)
  const [showFiltersPanel, setShowFiltersPanel] = useState(false)
  const autoLayoutDropdownRef = useRef<HTMLDivElement>(null)
  const actionsDropdownRef = useRef<HTMLDivElement>(null)
  const validationToolsDropdownRef = useRef<HTMLDivElement>(null)

  const reactFlowInstance = useGraphViewStore((s) => s.reactFlowInstance)

  const { selectedNodeId, layoutSpacingMode, setLayoutSpacingMode, redo, isGraphLoading } = useGraphStore(
    useShallow((s) => ({
      selectedNodeId: s.selectedNodeId,
      layoutSpacingMode: s.layoutSpacingMode,
      setLayoutSpacingMode: s.setLayoutSpacingMode,
      redo: s.redo,
      isGraphLoading: s.isLoading,
    }))
  )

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
    (direction: TextCardLayoutDirection) => {
      try {
        useGraphStore.getState().applyAutoLayout(direction)
        toast('Layout appliqué', 'success', 2000)
      } catch (err) {
        console.error('Rangement du graphe impossible :', err)
        toast('Rangement impossible. Réessayer.', 'error')
      }
    },
    [toast]
  )

  const handleOpenExportDialog = useCallback(() => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast(GRAPH_NOT_READY_MESSAGE, 'warning')
      return
    }
    setShowExportFormatDialog(true)
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const handleExportPNG = useCallback(async () => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast(GRAPH_NOT_READY_MESSAGE, 'warning')
      return
    }
    try {
      setShowExportFormatDialog(false)
      const filename = activeDialogueFilename.replace(/\.json$/i, '')
      await exportGraphToPNG(reactFlowInstance, filename, 1.0)
      toast('Export PNG réussi', 'success', 2000)
    } catch (err) {
      console.error('Export PNG impossible :', err)
      toast(IMAGE_EXPORT_FAILED_MESSAGE, 'error')
    }
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const handleExportSVG = useCallback(async () => {
    if (!reactFlowInstance || !activeDialogueFilename) {
      toast(GRAPH_NOT_READY_MESSAGE, 'warning')
      return
    }
    try {
      setShowExportFormatDialog(false)
      const filename = activeDialogueFilename.replace(/\.json$/i, '')
      await exportGraphToSVG(reactFlowInstance, filename)
      toast('Export SVG réussi', 'success', 2000)
    } catch (err) {
      console.error('Export SVG impossible :', err)
      toast(IMAGE_EXPORT_FAILED_MESSAGE, 'error')
    }
  }, [reactFlowInstance, activeDialogueFilename, toast])

  const PAN_DELTA = 50
  // Scène en lecture seule, ou graphe au téléphone (story 20.18 lot A) : ni Suppr ni CTRL+G.
  const phone = useScenePhone()
  const sceneReadOnly = useSceneReadOnly()
  const cardsReadOnly = phone || sceneReadOnly

  useKeyboardShortcuts(
    silencedWhen(canvasHidden, [
      {
        key: GRAPH_SHORTCUT_KEYS.aiGeneration,
        handler: (e) => {
          e.preventDefault()
          if (!cardsReadOnly && selectedNodeId && !isGraphLoading && !isLoadingDialogue && activeDialogueFilename) {
            useGraphViewStore.getState().requestWriteSlot(selectedNodeId)
          }
        },
        description: 'Ouvrir l’emplacement à écrire de la réplique',
        enabled:
          !cardsReadOnly && !!selectedNodeId && !isGraphLoading && !isLoadingDialogue && !!activeDialogueFilename,
      },
      {
        key: GRAPH_SHORTCUT_KEYS.jumpToNode,
        handler: (e) => {
          e.preventDefault()
          setShowJumpToNodeModal(true)
        },
        description: 'Aller à une réplique',
        enabled: () => !focusIsInModal(),
      },
      {
        key: 'delete',
        handler: (e) => {
          e.preventDefault()
          // Sans question : un toast propose d'annuler (story 20.18 lot C).
          const { selectedNodeId: current, selectedNodeIds } = useGraphStore.getState()
          removeNodesWithUndoToast(selectedNodeIds.length > 0 ? selectedNodeIds : current ? [current] : [])
        },
        description: 'Supprimer le nœud sélectionné',
        enabled: () => !cardsReadOnly && !!useGraphStore.getState().selectedNodeId,
      },
      {
        key: GRAPH_SHORTCUT_KEYS.search,
        handler: (e) => {
          e.preventDefault()
          setShowSearchBar((v) => {
            if (v) useGraphStore.getState().setHighlightedNodes([])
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
          if (reactFlowInstance) frameWholeGraph(reactFlowInstance, useGraphViewStore.getState().canvasElement, 200)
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
      reactFlowInstance,
    ]
  )

  const { isOpen: schemaPanelOpen, close: closeSchemaPanel, run: runSchemaValidation } = schemaValidation
  const handleToggleSchemaValidation = useCallback(() => {
    if (schemaPanelOpen) closeSchemaPanel()
    else void runSchemaValidation(validateSavedDialogue)
  }, [schemaPanelOpen, closeSchemaPanel, runSchemaValidation])

  const exportDownload = useUnityExportDownload()
  const unityExport = useUnityExport(toast, schemaValidation, exportDownload)

  return {
    showAutoLayoutDropdown,
    setShowAutoLayoutDropdown,
    showActionsDropdown,
    setShowActionsDropdown,
    showValidationToolsDropdown,
    setShowValidationToolsDropdown,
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
    showContextRulesModal,
    setShowContextRulesModal,
    schemaValidation,
    handleToggleSchemaValidation,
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
    validationToolsDropdownRef,
    reactFlowInstance,
    handleAutoLayout,
    handleOpenExportDialog,
    handleExportPNG,
    handleExportSVG,
    handleExportUnity: unityExport.handleExportUnity,
    handlePreviewExport: unityExport.handlePreviewExport,
    exportPreview: unityExport.preview,
    handleExportFromPreview: unityExport.handleExportFromPreview,
    closePreview: unityExport.closePreview,
    undo: undoLastGesture,
    redo,
    lastExportDownload: exportDownload.lastExportDownload,
    isExportDownloading: exportDownload.isDownloading,
    handleDownloadLastExport: exportDownload.handleDownloadLastExport,
    dismissExportDownload: exportDownload.dismissDownload,
  }
}

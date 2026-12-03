/**
 * Panneau de génération de dialogues.
 * 
 * Composant refactorisé utilisant des hooks métier et composants UI extraits.
 */
import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react'
import * as configAPI from '../../api/config'
import * as dialoguesAPI from '../../api/dialogues'
import { useGenerationStore } from '../../store/generationStore'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useContextStore } from '../../store/contextStore'
import { useGenerationActionsStore } from '../../store/generationActionsStore'
import { useLLMStore } from '../../store/llmStore'
import { useUiLayoutStore } from '../../store/uiLayoutStore'

import {
  MAX_GENERATION_OPTIONS,
  cancelBackgroundOptions,
  markMainOptionCancelled,
  releaseRunIfEmpty,
  useGenerationOptionsStore,
} from '../../store/generationOptionsStore'
import { GenerationOptionsComparison } from './GenerationOptionsComparison'
import { isInterruptionNotice } from './generationOptionsChrome'
import { useAuthorProfile } from '../../hooks/useAuthorProfile'
import { theme } from '../../theme'
import type { LLMModelResponse } from '../../types/api'
import { SystemPromptEditor } from './SystemPromptEditor'
import { SceneSelectionWidget } from './SceneSelectionWidget'
import { ScenesHomeLink } from '../graph/OpenInSceneLink'
import { DialogueFlagsPanel } from './DialogueFlagsPanel'
import { GenerationStreamingInline } from './GenerationStreamingInline'
import { ModelEffortPicker } from './ModelEffortPicker'
import { ModelSelector } from './ModelSelector'
import { PresetSelector } from './PresetSelector'
import { BriefTemplateSaver } from './BriefTemplateSaver'
import { GenerationSettingsDrawer } from './GenerationSettingsDrawer'
import { GenerationInputTabs } from './GenerationInputTabs'
import { useGenerationInputTab } from '../../hooks/useGenerationInputTab'
import { useGraphStore } from '../../store/graphStore'
import { useToast } from '../shared'
import { SaveStatusIndicator } from '../shared/SaveStatusIndicator'
import { StyledSelect } from '../shared/StyledSelect'
import {
  CONTEXT_TOKENS_LIMITS,
  COMPLETION_TOKENS_LIMITS,
  DEFAULT_MODEL,
  API_TIMEOUTS,
  REASONING_EFFORT_MODELS,
  reasoningEffortOptionsFor,
  REASONING_EFFORT_SHORT_LABELS,
} from '../../constants'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
// Hooks métier extraits
import { useGenerationOrchestrator } from '../../hooks/useGenerationOrchestrator'
import { useGenerationDraft } from '../../hooks/useGenerationDraft'
import { usePresetManagement } from '../../hooks/usePresetManagement'
// Composants UI extraits
import { GenerationPanelControls } from './GenerationPanelControls'
import { GenerationPanelModals } from './GenerationPanelModals'
import { useNarrowInlineSize } from '../../hooks/useNarrowInlineSize'
import { PANEL_COMFORT_MIN_WIDTH_PX, generationPanelChrome } from '../../theme/responsiveChrome'
import { GenerationPanelNarrowProvider } from './GenerationPanelNarrowContext'
import { redesignAccent, redesignFont, redesignHairline, redesignReadingColumn, redesignText } from '../../theme/redesignTokens'
import type { ReasoningEffort } from '../../types/api'

function formatTokensShort(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}K` : String(value)
}

export function GenerationPanel() {
  // Stores
  const {
    systemPromptOverride,
    gameRules,
    setSystemPromptOverride,
    setGameRules,
    // État streaming (Story 0.2)
    isGenerating,
    streamingContent,
    currentStep,
    isMinimized,
    error: streamingError,
    currentJobId,
    isInterrupting,
    unityDialogueResponse,
    interrupt,
    minimize,
    resetStreamingState,
    setInterrupting,
    setError: setStreamingError,
  } = useGenerationStore()
  
  const { authorProfile, updateProfile: updateAuthorProfile } = useAuthorProfile()
  const { model: selectedLLMModel, provider: currentProvider } = useLLMStore()
  
  // État local UI
  const [showBudgetBlockModal, setShowBudgetBlockModal] = useState(false)
  const [budgetBlockMessage] = useState<string>('')
  
  // État local UI
  const [userInstructions, setUserInstructions] = useState('')
  const maxContextTokens = useContextConfigStore((s) => s.contextTokenBudgetMax)
  const setMaxContextTokens = useContextConfigStore((s) => s.setContextTokenBudgetMax)
  const [maxCompletionTokens, setMaxCompletionTokens] = useState<number | null>(null)
  const [llmModel, setLlmModel] = useState<string>(DEFAULT_MODEL)
  const [reasoningEffort, setReasoningEffort] = useState<
    ReasoningEffort | null
  >(null)
  const [topP, setTopP] = useState<number | null>(null)
  const [temperature, setTemperature] = useState<number | null>(null)
  const [maxChoices, setMaxChoices] = useState<number | null>(null)
  const choicesMode: 'free' | 'capped' = maxChoices !== null ? 'capped' : 'free'
  const [availableModels, setAvailableModels] = useState<LLMModelResponse[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [narrativeTags, setNarrativeTags] = useState<string[]>([])
  const [previousDialoguePreview] = useState<string | null>(null)
  const [showResetConfirm, setShowResetConfirm] = useState(false)
  const [showModelSettings, setShowModelSettings] = useState(false)
  /** Onglet d'entrée actif ; le hook garantit le repli sur le brief en mode écriture. */
  const { activeTab: activeInputTab, setActiveTab: setActiveInputTab, tabsVisible } =
    useGenerationInputTab()

  /**
   * Charger un template écrit dans le brief : on y revient donc, sinon l'action reste
   * invisible — l'utilisateur applique un modèle et rien ne bouge sous ses yeux.
   * Ne concerne pas « copier vers mes templates », qui ne touche pas au brief.
   */
  const backToBriefAfter = useCallback(
    <T,>(handler: ((value: T) => void) | undefined) =>
      (value: T) => {
        handler?.(value)
        setActiveInputTab('brief')
      },
    [setActiveInputTab]
  )
  /** Compteur affiché sur l'onglet Flags — nombre de variables liées au dialogue. */
  const flagCount = useGraphStore((s) => s.dialogueFlagBindings?.length ?? 0)
  // `=== true` : certains mocks de test renvoient l'objet store entier au lieu du champ
  // sélectionné ; sans cette coercition le bouton serait désactivé à tort.
  const gddCatalogLoading = useContextStore((s) => s.gddCatalogLoading) === true
  const toast = useToast()
  
  const availableNarrativeTags = ['tension', 'humour', 'dramatique', 'intime', 'révélation']
  const maxContextSliderRef = useRef<HTMLInputElement>(null)
  const maxCompletionSliderRef = useRef<HTMLInputElement>(null)
  
  // Hooks métier extraits
  useEffect(() => {
    const getState = useGenerationStore.getState
    if (typeof getState !== 'function') {
      return
    }
    const st = getState() as { setGenerationUserInstructions?: (s: string) => void } | undefined
    if (!st) {
      return
    }
    const sync = st.setGenerationUserInstructions
    if (typeof sync === 'function') {
      sync(userInstructions)
    }
  }, [userInstructions])

  const draft = useGenerationDraft({
    userInstructions,
    maxContextTokens,
    maxCompletionTokens,
    llmModel,
    reasoningEffort,
    topP,
    maxChoices,
    choicesMode,
    narrativeTags,
    setUserInstructions,
    setMaxContextTokens,
    setMaxCompletionTokens,
    setLlmModel,
    setReasoningEffort,
    setTopP,
    setMaxChoices,
    setNarrativeTags,
    updateAuthorProfile,
  })
  
  const presets = usePresetManagement({
    userInstructions,
    setUserInstructions,
    setIsDirty: draft.markDirty,
    setSaveStatus: () => {
      // Draft hook gère saveStatus en interne - on peut appeler markDirty qui met à jour saveStatus
    },
    toast,
    topP,
    setTopP,
    reasoningEffort,
    setReasoningEffort,
    maxCompletionTokens,
    setMaxCompletionTokens,
    maxChoices,
    setMaxChoices,
    llmModel,
    setLlmModel,
    temperature,
    setTemperature,
  })
  
  // Synchroniser l'état local llmModel avec useLLMStore (Story 0.3)
  useEffect(() => {
    if (selectedLLMModel && selectedLLMModel !== llmModel) {
      setLlmModel(selectedLLMModel)
      draft.markDirty()
    }
  }, [selectedLLMModel, llmModel, draft])

  const orchestrator = useGenerationOrchestrator({
    userInstructions,
    maxContextTokens,
    maxCompletionTokens,
    llmModel,
    reasoningEffort,
    topP,
    maxChoices,
    choicesMode,
    narrativeTags,
    previousDialoguePreview,
    availableModels,
    setIsLoading,
    setError,
    setAvailableModels,
    setIsDirty: draft.markDirty,
    setUserInstructions,
    setMaxContextTokens,
    setMaxCompletionTokens,
    setMaxChoices,
    setNarrativeTags,
    setLlmModel,
    toast,
  })

  /**
   * Ferme l'EventSource proprement (utilisé pour l'interruption).
   * Utilise la connexion SSE de l'orchestrator (source de vérité unique).
   * 
   * NOTE: La connexion SSE est gérée par handleGenerate dans useGenerationHandlers,
   * qui appelle connectSSE(job.job_id) après la création du job.
   * Pas besoin de useEffect pour se connecter automatiquement ici.
   */
  const closeEventSource = useCallback(() => {
    orchestrator.disconnectSSE()
  }, [orchestrator])

  // Draft hook gère la sauvegarde automatique et le chargement
  // (logique extraite dans useGenerationDraft)

  // Cache pour les modèles LLM (TTL: 5 minutes)
  const modelsCacheRef = useRef<{ models: LLMModelResponse[], timestamp: number } | null>(null)
  const MODELS_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

  // Chargement des modèles LLM disponibles
  const loadModels = useCallback(async () => {
    // Vérifier le cache avant l'appel API
    if (modelsCacheRef.current && Date.now() - modelsCacheRef.current.timestamp < MODELS_CACHE_TTL) {
      setAvailableModels(modelsCacheRef.current.models)
      // Valider que le modèle actuel existe dans la liste
      if (modelsCacheRef.current.models.length > 0) {
        const currentModelExists = llmModel && modelsCacheRef.current.models.some(m => m.model_identifier === llmModel && m.model_identifier !== "unknown")
        if (!currentModelExists) {
          const firstModel = modelsCacheRef.current.models.find(m => m.model_identifier && m.model_identifier !== "unknown") || modelsCacheRef.current.models[0]
          if (firstModel && firstModel.model_identifier && firstModel.model_identifier !== "unknown") {
            setLlmModel(firstModel.model_identifier)
          }
        }
      }
      return
    }

    try {
      const response = await configAPI.listLLMModels()
      
      // Mettre à jour le cache
      modelsCacheRef.current = {
        models: response.models,
        timestamp: Date.now(),
      }
      
      setAvailableModels(response.models)
      // Valider que le modèle actuel existe dans la liste
      if (response.models.length > 0) {
        const currentModelExists = llmModel && response.models.some(m => m.model_identifier === llmModel && m.model_identifier !== "unknown")
        if (!currentModelExists) {
          const firstModel = response.models.find(m => m.model_identifier && m.model_identifier !== "unknown") || response.models[0]
          if (firstModel && firstModel.model_identifier && firstModel.model_identifier !== "unknown") {
            setLlmModel(firstModel.model_identifier)
          }
        }
      }
    } catch (err) {
      console.error('Erreur lors du chargement des modèles:', err)
      // En cas d'erreur, utiliser le cache même s'il est expiré si disponible
      if (modelsCacheRef.current) {
        setAvailableModels(modelsCacheRef.current.models)
      }
    }
  }, [llmModel, MODELS_CACHE_TTL])

  useEffect(() => {
    loadModels()
  }, [loadModels])

  // Raccourcis clavier
  const isGenerateShortcutBlocked = isLoading || orchestrator.isEstimating

  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+enter',
        handler: () => {
          if (!isGenerateShortcutBlocked) {
            orchestrator.handleGenerate()
          }
        },
        description: 'Générer un dialogue',
        enabled: !isGenerateShortcutBlocked,
      },
    ],
    [isGenerateShortcutBlocked, orchestrator.handleGenerate]
  )

  const { setActions } = useGenerationActionsStore()

  // Utiliser useRef pour stocker les handlers et éviter les boucles infinies
  const handlersRef = useRef({
    handleGenerate: orchestrator.handleGenerate,
    handlePreview: orchestrator.handlePreview,
    handleExportUnity: orchestrator.handleExportUnity,
    handleReset: orchestrator.handleReset,
    handleResetAll: orchestrator.handleResetAll,
    handleResetInstructions: orchestrator.handleResetInstructions,
    handleResetSelections: orchestrator.handleResetSelections,
    estimateTokens: orchestrator.estimateTokens,
  })
  
  // Mettre à jour la ref quand les handlers changent
  useEffect(() => {
    handlersRef.current = {
      handleGenerate: orchestrator.handleGenerate,
      handlePreview: orchestrator.handlePreview,
      handleExportUnity: orchestrator.handleExportUnity,
      handleReset: orchestrator.handleReset,
      handleResetAll: orchestrator.handleResetAll,
      handleResetInstructions: orchestrator.handleResetInstructions,
      handleResetSelections: orchestrator.handleResetSelections,
      estimateTokens: orchestrator.estimateTokens,
    }
  }, [
    orchestrator.handleGenerate,
    orchestrator.handlePreview,
    orchestrator.handleExportUnity,
    orchestrator.handleReset,
    orchestrator.handleResetAll,
    orchestrator.handleResetInstructions,
    orchestrator.handleResetSelections,
    orchestrator.estimateTokens,
  ])

  // Exposer les handlers via le store pour Dashboard
  useEffect(() => {
    setActions({
      handleGenerate: () => {
        void handlersRef.current.handleGenerate()
      },
      handlePreview: handlersRef.current.handlePreview,
      handleExportUnity: handlersRef.current.handleExportUnity,
      handleReset: handlersRef.current.handleReset,
      estimateTokens: handlersRef.current.estimateTokens,
      isLoading,
      isDirty: draft.isDirty,
      saveStatus: draft.saveStatus,
      draftLastSavedAt: draft.draftLastSavedAt,
    })
  }, [
    isLoading,
    draft.isDirty,
    draft.saveStatus,
    draft.draftLastSavedAt,
    setActions,
  ])
  
  // Initialiser le store au montage
  useEffect(() => {
    setActions({
      handleGenerate: () => {
        void handlersRef.current.handleGenerate()
      },
      handlePreview: handlersRef.current.handlePreview,
      handleExportUnity: handlersRef.current.handleExportUnity,
      handleReset: handlersRef.current.handleReset,
      estimateTokens: handlersRef.current.estimateTokens,
      isLoading,
      isDirty: draft.isDirty,
      saveStatus: draft.saveStatus,
      draftLastSavedAt: draft.draftLastSavedAt,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // Exécuter une seule fois au montage

  // Mettre à jour le style du slider en fonction de la valeur
  const applyRangeGradient = useCallback(
    (el: HTMLInputElement | null, value: number, min: number, max: number) => {
      if (!el) return
      const safeMax = Math.max(min + 1, max)
      const percentage = ((value - min) / (safeMax - min)) * 100
      const gradient = `linear-gradient(to right, ${theme.border.focus} 0%, ${theme.border.focus} ${percentage}%, ${theme.input.background} ${percentage}%, ${theme.input.background} 100%)`
      // Certains navigateurs dessinent la piste via les pseudo-éléments (track).
      // On expose donc le gradient en variable CSS pour l'utiliser sur la track.
      el.style.setProperty('--range-track-bg', gradient)
      // Et on le met aussi sur l'input pour les implémentations qui lisent le background directement.
      el.style.background = gradient
    },
    []
  )

  useEffect(() => {
    applyRangeGradient(
      maxContextSliderRef.current,
      maxContextTokens,
      CONTEXT_TOKENS_LIMITS.MIN,
      CONTEXT_TOKENS_LIMITS.MAX
    )
  }, [applyRangeGradient, maxContextTokens])

  useEffect(() => {
    const value = maxCompletionTokens ?? COMPLETION_TOKENS_LIMITS.DEFAULT
    applyRangeGradient(maxCompletionSliderRef.current, value, COMPLETION_TOKENS_LIMITS.MIN, COMPLETION_TOKENS_LIMITS.MAX)
  }, [applyRangeGradient, maxCompletionTokens])

  const { ref: generationScrollRef, isNarrow: isGenerationNarrow } = useNarrowInlineSize(
    PANEL_COMFORT_MIN_WIDTH_PX
  )
  const genChrome = isGenerationNarrow ? generationPanelChrome.narrow : generationPanelChrome.comfortable
  const writingMode = useUiLayoutStore((s) => s.writingMode)
  // 2a : pendant le run, le brief se range et le formulaire cède la colonne au texte
  // qui arrive. « voir » le redéploie sans interrompre la génération.
  // Valeurs déjà déstructurées du store plus haut : pas de seconde souscription, et
  // surtout pas de sélecteur — les mocks de test qui renvoient le store entier
  // rendraient un sélecteur inopérant ici (cf. `useGenerationRunActive`).
  const [briefExpandedDuringRun, setBriefExpandedDuringRun] = useState(false)
  const optionCount = useGenerationOptionsStore((s) => s.optionCount)
  const optionSlots = useGenerationOptionsStore((s) => s.slots)
  const parkedRun = useGenerationOptionsStore((s) => s.parkedRun)
  const writingSlot = optionSlots.find((s) => s.status === 'running' || s.status === 'pending')
  const runActive = isGenerating || isInterrupting || writingSlot !== undefined
  /**
   * Le flux principal a fini (ou ne tourne pas : « Variante ») et une autre option
   * écrit encore : c'est elle que le bloc de streaming suit, et c'est son job qu'on coupe.
   */
  const backgroundWriting = !isGenerating && !isInterrupting && writingSlot !== undefined
  const writingSlotIndex = backgroundWriting ? writingSlot.index : null
  const backgroundText = useGenerationOptionsStore((s) =>
    writingSlotIndex === null ? '' : (s.liveText[writingSlotIndex] ?? '')
  )
  /** Le résultat occupe la colonne : à plusieurs options dès le départ, à une seule quand elle est prête. */
  const comparisonActive =
    optionSlots.length >= 2 || optionSlots.some((s) => s.status === 'completed')
  /** À une seule option, le texte reste dans la colonne de lecture : pas de saut à la fin du flux. */
  const comparisonWide = optionSlots.length >= 2
  /**
   * Le brief se range dès qu'autre chose occupe la colonne : le texte qui arrive
   * (2a) ou les options à trancher (2b). Il reste rappelable d'un lien — c'est un
   * repli, pas une suppression.
   */
  const briefCollapsedByContext = runActive || comparisonActive
  const showGenerationForm = !briefCollapsedByContext || briefExpandedDuringRun
  useEffect(() => {
    if (!briefCollapsedByContext) setBriefExpandedDuringRun(false)
  }, [briefCollapsedByContext])
  /** 2c : chips de ton, flags et réglages se condensent dans la barre de pied. */
  const showFormExtras = showGenerationForm && !writingMode

  // L'option 1 est le stream principal — quand il aboutit (ou échoue), refléter son état
  // dans le slot 0. Avant le paint : à une seule option, le texte passe sans image vide du
  // bloc de streaming à la vue de résultat. `currentStep` et non la seule réponse : celle
  // du run précédent est encore dans le store au démarrage du suivant. `jobId` : le slot 0
  // relancé en « Variante » n'appartient plus au flux principal.
  useLayoutEffect(() => {
    const slot0 = optionSlots.find((s) => s.index === 0)
    if (!slot0 || slot0.status !== 'running' || slot0.jobId !== currentJobId) return
    if (currentStep === 'Complete' && unityDialogueResponse) {
      useGenerationOptionsStore
        .getState()
        .updateSlot(0, { status: 'completed', result: unityDialogueResponse })
    } else if (streamingError) {
      useGenerationOptionsStore.getState().updateSlot(0, { status: 'error', error: streamingError })
    }
  }, [optionSlots, currentJobId, currentStep, unityDialogueResponse, streamingError])

  /**
   * Interruption de la génération en cours : annulation du job puis remise à zéro de l'état SSE.
   * Comportement inchangé depuis la modale de progression (Story 0.8).
   */
  const handleInterruptGeneration = useCallback(async () => {
    // Multi-options : annuler aussi les jobs d'arrière-plan (2b).
    cancelBackgroundOptions()

    if (backgroundWriting) {
      // Le flux principal est terminé : il n'y a ni job à annuler ni avis à laisser en place.
      releaseRunIfEmpty()
      return
    }

    // Afficher "Interruption en cours..."
    setInterrupting(true)
    markMainOptionCancelled()

    // Appeler l'API de cancel avec le job_id avec timeout de 10s
    if (currentJobId) {
      try {
        const cancelPromise = dialoguesAPI.cancelGenerationJob(currentJobId).catch((err) => {
          console.warn('Erreur lors de l\'annulation du job:', err)
          return 'error' as const
        })
        const timeoutPromise = new Promise<'timeout'>((resolve) =>
          setTimeout(() => resolve('timeout'), API_TIMEOUTS.CANCEL_JOB)
        )

        const result = await Promise.race([cancelPromise, timeoutPromise])

        // Si timeout atteint ou erreur, force close EventSource
        if (result === 'timeout' || result === 'error') {
          closeEventSource()
          setStreamingError('Interruption terminée')
        } else {
          // Interruption réussie
          closeEventSource()
          setStreamingError('Génération interrompue')
        }
      } catch (err) {
        console.warn('Erreur lors de l\'annulation du job:', err)
        closeEventSource()
        setStreamingError('Interruption terminée')
      }
    } else {
      closeEventSource()
      setStreamingError('Génération interrompue')
    }

    // `interrupt()` remet à zéro streamingContent et error : l'appeler ici effacerait
    // l'avis d'interruption et le texte déjà écrit avant tout rendu. On laisse donc le
    // bloc afficher « Génération interrompue » + le partiel, puis on nettoie au timeout.
    setTimeout(() => {
      setInterrupting(false)
      interrupt()
      resetStreamingState()
      setIsLoading(false)
      releaseRunIfEmpty()
    }, 2000)
  }, [
    backgroundWriting,
    currentJobId,
    closeEventSource,
    interrupt,
    resetStreamingState,
    setInterrupting,
    setStreamingError,
  ])

  /**
   * Seconde sortie de l'écran 2a : couper l'appel **sans** jeter le texte déjà streamé.
   * Contrairement à `handleInterruptGeneration`, on ne remet pas l'état à zéro : le bloc
   * reste affiché avec son partiel, l'utilisateur le ferme quand il l'a récupéré.
   */
  const handleKeepPartialGeneration = useCallback(async () => {
    cancelBackgroundOptions()
    markMainOptionCancelled()
    if (currentJobId) {
      await dialoguesAPI.cancelGenerationJob(currentJobId).catch((err) => {
        console.warn('Erreur lors de l\'annulation du job:', err)
      })
    }
    closeEventSource()
    setStreamingError('Génération interrompue — texte conservé')
    setIsLoading(false)
  }, [currentJobId, closeEventSource, setStreamingError])

  const handleCloseStreaming = useCallback(() => {
    closeEventSource()
    resetStreamingState()
    setIsLoading(false)
  }, [closeEventSource, resetStreamingState])

  /**
   * « Garder » tranche : ce qui écrit encore s'arrête, le lot se range et le brief revient.
   * L'option gardée reste à droite (« Dialogue généré ») et le lot reste rappelable.
   */
  const handleOptionKept = useCallback(() => {
    cancelBackgroundOptions()
    if (isGenerating) {
      markMainOptionCancelled()
      if (currentJobId) {
        void dialoguesAPI.cancelGenerationJob(currentJobId).catch((err) => {
          console.warn('Erreur lors de l\'annulation du job:', err)
        })
      }
      closeEventSource()
      resetStreamingState()
      setIsLoading(false)
    }
    useGenerationOptionsStore.getState().parkRun()
  }, [isGenerating, currentJobId, closeEventSource, resetStreamingState])

  // « Garder et continuer » (panneau droit) sauvegarde puis vide la réponse : même sortie
  // que « Garder », sinon la comparaison survit à un résultat déjà écrit.
  const previousResponseRef = useRef(unityDialogueResponse)
  useEffect(() => {
    const emptied = previousResponseRef.current != null && unityDialogueResponse == null
    previousResponseRef.current = unityDialogueResponse
    if (emptied && comparisonActive && !runActive) {
      useGenerationOptionsStore.getState().parkRun()
    }
  }, [unityDialogueResponse, comparisonActive, runActive])

  /** Même garde que l'ancien bouton du pied : génération, estimation, catalogue GDD. */
  const isGeneratePrimaryDisabled =
    isLoading || orchestrator.isEstimating || gddCatalogLoading

  const modelSettingsSummary = [
    llmModel,
    REASONING_EFFORT_SHORT_LABELS[reasoningEffort ?? 'none'],
    `${formatTokensShort(maxContextTokens)}/${formatTokensShort(maxCompletionTokens ?? COMPLETION_TOKENS_LIMITS.DEFAULT)}`,
    maxChoices === null ? 'libre' : `≤ ${maxChoices}`,
  ].join(' · ')

  /**
   * Hauteur commune de la rangée d'action : « Générer », la pastille de réglages
   * et le compteur « × N » se touchent, ils se mesurent donc au même trait.
   * Le compteur était figé à 46 et dépassait le bouton en mode écriture.
   */
  const actionRowHeight = writingMode ? 38 : 46

  // 2c : modèle et raisonnement sont déjà lisibles sur la pastille voisine — la
  // ligne de métriques ne répète que ce qu'elle seule porte.
  const advancedSettingsSummary = [
    `${formatTokensShort(maxContextTokens)}/${formatTokensShort(maxCompletionTokens ?? COMPLETION_TOKENS_LIMITS.DEFAULT)}`,
    maxChoices === null ? 'libre' : `≤ ${maxChoices}`,
  ].join(' · ')

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: theme.background.panel }}>
      <GenerationPanelNarrowProvider value={isGenerationNarrow}>
      <div
        ref={generationScrollRef}
        style={{
          padding: genChrome.containerPadding,
          flex: 1,
          overflowY: 'auto',
          minWidth: 0,
          // Le contenu défile ; la barre d'action est ancrée en dehors (voir plus
          // bas), donc plus besoin de forcer un flux vertical pleine hauteur ici.
          // Colonne de lecture 660px centrée (écran 1c) — 760px en mode écriture (2c).
          // 2b : la comparaison n'est pas une lecture, elle prend toute la largeur
          // (option ouverte + colonne diagnostic ne tiennent pas dans 660px).
          width: '100%',
          // Mode écriture : largeur fixe de la maquette. Sinon : marges flexibles
          // plafonnées, la colonne prend le reste — sur un écran large, une largeur
          // fixe rejetterait le texte au milieu d'un vide qui grandit sans fin.
          maxWidth: isGenerationNarrow || comparisonWide
            ? undefined
            : writingMode
              ? redesignReadingColumn.writingMode
              : undefined,
          paddingLeft:
            isGenerationNarrow || comparisonWide || writingMode
              ? undefined
              : redesignReadingColumn.sideGutter,
          paddingRight:
            isGenerationNarrow || comparisonWide || writingMode
              ? undefined
              : redesignReadingColumn.sideGutter,
          marginLeft: isGenerationNarrow ? undefined : 'auto',
          marginRight: isGenerationNarrow ? undefined : 'auto',
          boxSizing: 'border-box',
        }}
      >
        {/* Le titre de scène ouvre la colonne sur tous les états (1c, 2a, 2b) : c'est
            le repère qui ne bouge pas pendant que le reste se transforme. */}
        {/* Passerelle vers l'Accueil des scènes (story 20.5) ; Générer y migre en 20.11. */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 5 }}>
          <ScenesHomeLink testId="generation-scenes-link" />
        </div>
        <SceneSelectionWidget />

        {/* Comparaison des options (écran 2b). Le bloc de streaming (2a) s'y insère sous
            l'en-tête « OPTION n SUR N » : à plusieurs options, il garde le texte et les
            sorties (Interrompre, ÉCHAP) pendant que les options arrivent. */}
        <GenerationOptionsComparison
          onEditKept={() => {
            // « Éditer » garde l'option puis ouvre l'onglet Édition, seule surface
            // d'édition du dialogue généré.
            useGenerationActionsStore.getState().actions?.handlePreview?.()
          }}
          onKept={handleOptionKept}
          briefExpanded={briefExpandedDuringRun}
          onEditBrief={() => setBriefExpandedDuringRun((v) => !v)}
          streamingBlock={
            <GenerationStreamingInline
              isActive={
                runActive ||
                // Une vraie erreur a sa rangée dans la comparaison ; l'avis d'interruption,
                // lui, porte le texte conservé.
                (Boolean(streamingError) &&
                  (!comparisonActive || isInterruptionNotice(streamingError ?? ''))) ||
                (currentStep === 'Complete' && !comparisonActive && !parkedRun)
              }
              content={backgroundWriting ? backgroundText : streamingContent}
              currentStep={backgroundWriting ? 'Generating' : currentStep}
              isMinimized={isMinimized}
              error={backgroundWriting ? null : streamingError}
              isInterrupting={isInterrupting}
              reasoningTrace={backgroundWriting ? null : (unityDialogueResponse?.reasoning_trace ?? null)}
              onInterrupt={() => {
                void handleInterruptGeneration()
              }}
              onKeepPartial={
                backgroundWriting
                  ? undefined
                  : () => {
                      void handleKeepPartialGeneration()
                    }
              }
              onMinimize={minimize}
              onClose={handleCloseStreaming}
            />
          }
        />

      {/* Le lot rangé par « Garder » reste à un clic : l'option gardée, elle, est à droite. */}
      {parkedRun && !runActive && !comparisonActive && (
        <div
          data-testid="kept-option-recall"
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'flex-end',
            gap: 9,
            marginBottom: 14,
            fontSize: '12px',
            color: redesignText.muted,
          }}
        >
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.12em' }}>
            {parkedRun.keptIndex === null
              ? 'RÉSULTAT GARDÉ'
              : parkedRun.slots.length > 1
                ? `OPTION ${parkedRun.keptIndex + 1} GARDÉE`
                : 'OPTION GARDÉE'}
          </span>
          <button
            type="button"
            data-testid="kept-option-reopen"
            onClick={() => useGenerationOptionsStore.getState().restoreRun()}
            style={{
              border: 'none',
              background: 'none',
              padding: 0,
              cursor: 'pointer',
              color: redesignText.secondary,
              fontSize: '12px',
            }}
          >
            {parkedRun.slots.length > 1 ? 'revoir les options' : 'revoir le résultat'}
          </button>
        </div>
      )}

      {/* 2a : pendant le run, le brief se replie en une ligne avec son coût. */}
      {runActive && !briefExpandedDuringRun && (
        <div
          data-testid="brief-collapsed-line"
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'flex-end',
            gap: 6,
            marginBottom: 22,
            fontSize: '12px',
            color: redesignText.muted,
          }}
        >
          <span>brief · {Math.max(1, Math.ceil(userInstructions.length / 4))} tok ·</span>
          <button
            type="button"
            data-testid="brief-reveal"
            onClick={() => setBriefExpandedDuringRun(true)}
            style={{
              border: 'none',
              background: 'none',
              padding: 0,
              cursor: 'pointer',
              color: redesignText.secondary,
              fontSize: '12px',
            }}
          >
            voir
          </button>
        </div>
      )}

      {/* Chips de ton (écran 1c) — juste sous le titre de scène. */}
      <div
        style={{
          display: showFormExtras ? 'flex' : 'none',
          flexWrap: 'wrap',
          gap: 7,
          marginBottom: 22,
        }}
      >
        {availableNarrativeTags.map((tag) => {
          const active = narrativeTags.includes(tag)
          return (
            <button
              key={tag}
              type="button"
              onClick={() => {
                setNarrativeTags(
                  active ? narrativeTags.filter((t) => t !== tag) : [...narrativeTags, tag],
                )
                draft.markDirty()
              }}
              style={{
                height: 25,
                padding: '0 10px',
                borderRadius: 99,
                border: active
                  ? '1px solid rgba(79,127,255,0.4)'
                  : '1px solid rgba(255,255,255,0.12)',
                backgroundColor: active ? 'rgba(79,127,255,0.1)' : 'transparent',
                color: active ? redesignAccent.light : redesignText.muted,
                fontSize: '11.5px',
                display: 'flex',
                alignItems: 'center',
                cursor: 'pointer',
              }}
            >
              {tag}
            </button>
          )
        })}
      </div>

      <div style={{ display: showGenerationForm ? 'block' : 'none' }}>
        {/* La colonne est la zone d'ENTRÉE : ses onglets sont les trois familles
            qu'on rédige. Un onglet annonce qu'il remplace la surface — c'est ce que
            les anciens liens ne disaient pas. Masqué en mode écriture, où seul le
            brief a cours. */}
        {tabsVisible && (
          <GenerationInputTabs
            activeTab={activeInputTab}
            onSelect={setActiveInputTab}
            flagCount={flagCount}
          />
        )}

        <div data-testid="generation-input-panel">
          {activeInputTab === 'brief' && (
            <>
              <SystemPromptEditor
                userInstructions={userInstructions}
                onUserInstructionsChange={(value) => {
                  setUserInstructions(value)
                  draft.markDirty()
                }}
              />
              <BriefTemplateSaver getConfiguration={presets.getCurrentConfiguration} />
            </>
          )}
          {activeInputTab === 'flags' && <DialogueFlagsPanel />}
          {activeInputTab === 'templates' && (
            <PresetSelector
              onPresetLoaded={backToBriefAfter(presets.handlePresetLoaded)}
              onTemplateLoaded={backToBriefAfter(presets.handleTemplateLoaded)}
              onPrebuiltLoaded={backToBriefAfter(presets.handlePrebuiltLoaded)}
              onSuggestionLoaded={backToBriefAfter(presets.handleSuggestionLoaded)}
              getCurrentConfiguration={presets.getCurrentConfiguration}
              saveStatus={draft.saveStatus}
            />
          )}
        </div>
      </div>

      {showFormExtras && (
        <GenerationSettingsDrawer
          open={showModelSettings}
          onToggle={() => setShowModelSettings((v) => !v)}
          summary={modelSettingsSummary}
          authorProfile={authorProfile}
          onAuthorProfileChange={(value) => {
            updateAuthorProfile(value)
            draft.markDirty()
          }}
          gameRules={gameRules}
          onGameRulesChange={(value) => {
            setGameRules(value)
            draft.markDirty()
          }}
          systemPromptOverride={systemPromptOverride}
          onSystemPromptChange={(value) => {
            setSystemPromptOverride(value)
            draft.markDirty()
          }}
        >
      {/* Sélecteur de modèle LLM (Story 0.3) */}
      <div style={{ marginBottom: '1rem' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: isGenerationNarrow ? 'wrap' : 'nowrap',
            gap: `${genChrome.controlGapRem}rem`,
            alignItems: 'flex-start',
          }}
        >
          {/* Colonne Modèle */}
          <div style={{ flex: isGenerationNarrow ? '1 1 100%' : '1', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <label
                htmlFor="model-select"
                style={{
                  color: theme.text.primary,
                  fontSize: `${genChrome.labelFontRem}rem`,
                  fontWeight: 500,
                }}
              >
                Modèle
              </label>
              <div style={{ position: 'relative', display: 'inline-block' }}>
                <button
                  type="button"
                  style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '12px',
                    border: `1px solid ${theme.border.primary}`,
                    backgroundColor: theme.background.secondary,
                    color: theme.text.secondary,
                    cursor: 'pointer',
                    fontSize: '14px',
                    fontWeight: 'bold',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                  }}
                  title={`Provider actuel: ${currentProvider === 'openai' ? 'OpenAI' : 'Mistral'}`}
                >
                  ?
                </button>
              </div>
            </div>
            <ModelSelector />
          </div>

          {/* Colonne Niveau de raisonnement */}
          {(REASONING_EFFORT_MODELS as readonly string[]).includes(llmModel) && (
            <div style={{ flex: isGenerationNarrow ? '1 1 100%' : '1', minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                <label
                  htmlFor="reasoning-effort-select"
                  style={{
                    color: theme.text.primary,
                    fontSize: `${genChrome.labelFontRem}rem`,
                    fontWeight: 500,
                  }}
                >
                  Niveau de raisonnement
                </label>
                <div style={{ position: 'relative', display: 'inline-block' }}>
                  <button
                    type="button"
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '12px',
                      border: `1px solid ${theme.border.primary}`,
                      backgroundColor: theme.background.secondary,
                      color: theme.text.secondary,
                      cursor: 'pointer',
                      fontSize: '14px',
                      fontWeight: 'bold',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: 0,
                    }}
                    title="Contrôle la profondeur de raisonnement (none → max selon le modèle). Plus élevé = meilleure qualité mais plus lent et plus coûteux."
                  >
                    ?
                  </button>
                </div>
              </div>
              <StyledSelect
                id="reasoning-effort-select"
                value={reasoningEffort || 'none'}
                onChange={(e) => {
                  const newValue = e.target.value as ReasoningEffort
                  setReasoningEffort(newValue === 'none' ? null : newValue)
                  draft.markDirty()
                }}
                style={{ 
                  width: '100%', 
                  padding: genChrome.selectTriggerPadding, 
                  boxSizing: 'border-box',
                  backgroundColor: theme.input.background,
                  border: `1px solid ${theme.input.border}`,
                  color: theme.input.color,
                  borderRadius: '4px',
                  fontSize: `${genChrome.selectTextFontRem}rem`,
                }}
              >
                <>
                  {reasoningEffortOptionsFor(llmModel).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.hint ? `${option.label} (${option.hint.toLowerCase()})` : option.label}
                    </option>
                  ))}
                </>
              </StyledSelect>
            </div>
          )}
          
          {/* Contrôle Top_p */}
          <div
            style={{
              marginTop: isGenerationNarrow ? 0 : '1rem',
              flex: isGenerationNarrow ? '1 1 100%' : undefined,
              minWidth: isGenerationNarrow ? 0 : undefined,
              width: isGenerationNarrow ? '100%' : undefined,
            }}
          >
            <label style={{ 
              display: 'block', 
              marginBottom: '0.5rem', 
              fontSize: `${genChrome.labelFontRem}rem`,
              color: theme.text.secondary,
              fontWeight: 500
            }}>
              Top_p (Nucleus Sampling)
              <span style={{ 
                marginLeft: '0.5rem', 
                fontSize: '0.8rem', 
                color: theme.text.tertiary,
                fontWeight: 'normal'
              }}>
                {topP !== null && topP !== undefined ? `(${topP.toFixed(1)})` : '(non utilisé)'}
              </span>
            </label>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: `${genChrome.controlGapRem}rem`,
                flexWrap: isGenerationNarrow ? 'wrap' : 'nowrap',
              }}
            >
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={topP ?? 0.5}
                onChange={(e) => {
                  const value = parseFloat(e.target.value)
                  setTopP(value === 0.5 ? null : value)
                  draft.markDirty()
                }}
                style={{ 
                  flex: 1,
                  height: '6px',
                  borderRadius: '3px',
                  background: theme.input.background,
                  outline: 'none',
                }}
              />
              <input
                type="number"
                min="0"
                max="1"
                step="0.1"
                value={topP ?? ''}
                placeholder="Auto"
                onChange={(e) => {
                  const value = e.target.value === '' ? null : parseFloat(e.target.value)
                  if (value === null || (value >= 0 && value <= 1)) {
                    setTopP(value)
                    draft.markDirty()
                  }
                }}
                style={{ 
                  width: '80px', 
                  padding: genChrome.selectTriggerPadding, 
                  boxSizing: 'border-box',
                  backgroundColor: theme.input.background,
                  border: `1px solid ${theme.input.border}`,
                  color: theme.input.color,
                  borderRadius: '4px',
                  fontSize: `${genChrome.selectTextFontRem}rem`,
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setTopP(null)
                  draft.markDirty()
                }}
                style={{
                  padding: genChrome.buttonPadding,
                  backgroundColor: theme.button.secondary.background,
                  color: theme.button.secondary.color,
                  border: `1px solid ${theme.button.secondary.border}`,
                  borderRadius: '4px',
                  cursor: 'pointer',
                  fontSize: `${genChrome.buttonFontRem}rem`,
                }}
              >
                Réinitialiser
              </button>
            </div>
            <div style={{ 
              marginTop: '0.25rem', 
              fontSize: '0.75rem', 
              color: theme.text.tertiary 
            }}>
              {topP === null ? (
                'Non utilisé — les modèles GPT actuels n\'acceptent ni temperature ni top_p ; régler le niveau de raisonnement.'
              ) : topP < 0.3 ? (
                'Focalisé (réponses plus déterministes)'
              ) : topP > 0.7 ? (
                'Diversifié (réponses plus créatives)'
              ) : (
                'Équilibré'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Contrôles de génération (sliders tokens, max choix, tags narratifs) */}
      <GenerationPanelControls
        maxContextTokens={maxContextTokens}
        maxCompletionTokens={maxCompletionTokens}
        maxChoices={maxChoices}
        narrativeTags={narrativeTags}
        availableNarrativeTags={availableNarrativeTags}
        validationErrors={orchestrator.validationErrors}
        configFixes={orchestrator.configFixes}
        onApplyConfigFixes={orchestrator.applyConfigFixesToState}
        tokenCount={orchestrator.tokenCount}
        onMaxContextTokensChange={(value) => {
          setMaxContextTokens(value)
          draft.markDirty()
        }}
        onMaxCompletionTokensChange={(value) => {
          setMaxCompletionTokens(value)
          draft.markDirty()
        }}
        onMaxChoicesChange={(value) => {
          setMaxChoices(value)
          draft.markDirty()
        }}
        onNarrativeTagsChange={(tags) => {
          setNarrativeTags(tags)
          draft.markDirty()
        }}
        onDirty={draft.markDirty}
      />
        </GenerationSettingsDrawer>
      )}

      {error && (
        <div style={{ 
          color: theme.state.error.color, 
          marginTop: '1rem', 
          padding: '0.5rem', 
          backgroundColor: theme.state.error.background, 
          borderRadius: '4px' 
        }}>
          {error}
        </div>
      )}
      </div>

      {/* Barre d'action bas de colonne de lecture (écran 1c) : réglages résumés, bouton, coût.
          2a : masquée pendant le run — les deux sorties vivent dans le bloc de streaming.
          2c : une seule rangée — mots · tokens · coût à gauche, réglages + Générer à droite. */}
      <div
        data-testid="generation-primary-action"
        // 2a : les deux sorties vivent dans le bloc de streaming. 2b : l'action
        // primaire est « Garder et continuer », et relancer passe par
        // « Régénérer les N ». Dans les deux cas la barre revient dès que
        // l'utilisateur redéploie le brief.
        hidden={!showGenerationForm}
        style={{
          borderTop: `1px solid ${redesignHairline.strong}`,
          paddingTop: writingMode ? 16 : 13,
          // Ancrée par la structure (sœur du conteneur défilant), plus par une
          // marge : `marginTop: auto` la collait au bas du *contenu*, donc elle
          // partait sous le tiroir bas dès que le contenu débordait (mesuré à
          // 1024x800 : barre en 739-824, colonne défilante arrêtée à 764).
          marginTop: 0,
          flexShrink: 0,
          paddingBottom: writingMode ? 40 : 0,
          // `display` explicite : un `display` inline l'emporte sur la règle UA
          // `[hidden] { display: none }`, donc l'attribut seul ne masquerait rien.
          display: showGenerationForm ? 'flex' : 'none',
          flexDirection: writingMode ? 'row' : 'column',
          alignItems: writingMode ? 'center' : undefined,
          justifyContent: writingMode ? 'space-between' : undefined,
          gap: writingMode ? 22 : 9,
          flexWrap: 'wrap',
        }}
      >
        {writingMode && (
          <span
            data-testid="writing-mode-metrics"
            style={{
              display: 'flex',
              gap: 22,
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.05em',
              color: redesignText.label,
              whiteSpace: 'nowrap',
            }}
          >
            <span>
              {userInstructions.trim() ? userInstructions.trim().split(/\s+/).length : 0} MOTS
            </span>
            {orchestrator.tokenCount != null && (
              <span>{orchestrator.tokenCount.toLocaleString('fr-FR')} TOKENS</span>
            )}
          </span>
        )}
        {writingMode && (
          <span
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '11px',
              color: redesignText.muted,
              whiteSpace: 'nowrap',
              marginLeft: 'auto',
            }}
          >
            {advancedSettingsSummary}
          </span>
        )}
        {/* `wrap` + le `minWidth` du bouton primaire : sous ~470px les réglages
            passent à la ligne au lieu d'écraser « Générer » (mesuré à 320px :
            libellé cassé sur trois lignes et compteur d'options hors cadre).
            `alignItems: center` garde pastille et « × N » alignés sur le bouton. */}
        <div
          style={{
            display: 'flex',
            gap: 9,
            flexShrink: 0,
            minWidth: 0,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <button
            type="button"
            onClick={() => void orchestrator.handleGenerate()}
            disabled={isGeneratePrimaryDisabled}
            style={{
              height: actionRowHeight,
              padding: writingMode ? '0 20px' : undefined,
              borderRadius: 6,
              border: 'none',
              backgroundColor: redesignAccent.fill,
              color: theme.button.primary.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 11,
              cursor: isGeneratePrimaryDisabled ? 'not-allowed' : 'pointer',
              opacity: isGeneratePrimaryDisabled ? 0.6 : 1,
              flex: 1,
              // Plancher de lisibilité du libellé : c'est lui qui déclenche le
              // passage à la ligne du conteneur plutôt que l'écrasement.
              minWidth: 200,
            }}
          >
            <span style={{ fontSize: writingMode ? '13.5px' : '14.5px', fontWeight: 600 }}>
              {optionCount > 1
                ? `Générer ${optionCount} options`
                : writingMode
                  ? 'Générer'
                  : 'Générer le premier nœud'}
            </span>
            <span
              style={{
                fontFamily: redesignFont.mono,
                fontSize: '11px',
                // Blanc pur sur `redesignAccent.fill` : 4,75:1 (AA). Le rappel se distingue
                // par sa police mono, pas par une opacité réduite. Remplace l'arbitrage du
                // 2026-08-06 (accent figé, 3,61:1), levé lors de l'intégration du design system.
                color: theme.button.primary.color,
              }}
            >
              CTRL+↵
            </span>
          </button>
          <ModelEffortPicker
            reasoningEffort={reasoningEffort}
            onReasoningEffortChange={(value) => {
              setReasoningEffort(value)
              draft.markDirty()
            }}
            // Volontairement pas `isGeneratePrimaryDisabled` : ce prédicat couvre
            // aussi le chargement du catalogue GDD et l'estimation, pendant lesquels
            // choisir son modèle reste légitime. Seul un run en vol fige le réglage.
            disabled={isLoading}
            height={actionRowHeight}
          />
          {/* 2b : nombre d'options par génération — N appels LLM parallèles, plafonnés. */}
          <button
            type="button"
            data-testid="generation-option-count"
            onClick={() =>
              useGenerationOptionsStore
                .getState()
                .setOptionCount(optionCount >= MAX_GENERATION_OPTIONS ? 1 : optionCount + 1)
            }
            disabled={isGeneratePrimaryDisabled}
            title={`Nombre d'options générées en parallèle (coût ×${optionCount}). Cliquer pour changer — max ${MAX_GENERATION_OPTIONS}.`}
            style={{
              height: actionRowHeight,
              padding: '0 14px',
              borderRadius: 6,
              border: `1px solid ${theme.button.default.border}`,
              backgroundColor: 'transparent',
              color: optionCount > 1 ? redesignAccent.light : redesignText.secondary,
              fontFamily: redesignFont.mono,
              fontSize: '11px',
              letterSpacing: '0.05em',
              cursor: isGeneratePrimaryDisabled ? 'not-allowed' : 'pointer',
              opacity: isGeneratePrimaryDisabled ? 0.6 : 1,
              flexShrink: 0,
              // Dernier de la rangée : sans cette marge il touche le bord du panneau.
              marginRight: 9,
            }}
          >
            × {optionCount}
          </button>
        </div>
        {/* L'état du brouillon ne dépend pas d'une estimation : conditionner toute
            la ligne au décompte de tokens le faisait disparaître tant qu'aucune
            estimation n'avait eu lieu — alors qu'il était toujours visible du temps
            où il vivait dans l'en-tête du panneau droit. */}
        {(orchestrator.tokenCount != null || draft.saveStatus) && !writingMode && (
          <div
            style={{
              textAlign: 'center',
              fontFamily: redesignFont.mono,
              fontSize: '10.5px',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: redesignText.label,
            }}
          >
            {orchestrator.tokenCount != null
              ? `${orchestrator.tokenCount.toLocaleString('fr-FR')} tokens · ${llmModel}`
              : llmModel}
            {/* L'état du brouillon se lit là où l'on écrit — il vient de l'en-tête du
                panneau droit, où il rognait la place des onglets. */}
            {draft.saveStatus ? (
              <>
                {' · '}
                <SaveStatusIndicator
                  appearance="discreet"
                  status={draft.saveStatus}
                  lastSavedAt={draft.draftLastSavedAt}
                  style={{ display: 'inline-flex', verticalAlign: 'baseline' }}
                />
              </>
            ) : null}
          </div>
        )}
      </div>
      </GenerationPanelNarrowProvider>
      
      {/* Modals (reset confirm, preset validation, budget block) */}
      <GenerationPanelModals
        showResetConfirm={showResetConfirm}
        showBudgetBlock={showBudgetBlockModal}
        budgetBlockMessage={budgetBlockMessage}
        validationResult={presets.validationResult}
        isValidationModalOpen={presets.isValidationModalOpen}
        onResetConfirm={() => {
          if (draft.isDirty) {
            orchestrator.handleResetAll()
          } else {
            orchestrator.handleReset()
          }
          setShowResetConfirm(false)
        }}
        onResetCancel={() => setShowResetConfirm(false)}
        onBudgetBlockClose={() => setShowBudgetBlockModal(false)}
        onValidationClose={presets.handleValidationClose}
        onValidationConfirm={presets.handleValidationConfirm}
        validationEntityLabel={presets.validationEntityLabel}
      />
    </div>
  )
}


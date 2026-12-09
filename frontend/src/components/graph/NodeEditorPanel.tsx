/**
 * Panel pour éditer les propriétés d'un nœud sélectionné.
 * Version avec React Hook Form + Zod pour validation.
 *
 * Story 16.4 Task 3 (AC 4) : Lecture depuis la projection (nodes), écriture via updateNode
 * qui en mode document SoT met à jour le document puis recalcule la projection. Les identités
 * stables (node.id, choiceId) évitent un reset du panel après édition. Debounce/throttle inchangés.
 */
import { memo, useEffect, useState, useCallback, useRef, useMemo } from 'react'
import { useForm, FormProvider, useFormContext, useFieldArray, Controller, type FieldErrors } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useShallow } from 'zustand/react/shallow'
import type { Node } from 'reactflow'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { InlineFieldError, fieldErrorBorder } from '../shared/InlineFieldError'
import { useToast } from '../shared'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import {
  editableFieldInputStyle,
  editableFieldLabelStyle,
  editableFieldTextareaStyle,
  readonlyFieldInputStyle,
  readonlyFieldLabelStyle,
} from '../../theme/fieldTokens'
import { getErrorMessage } from '../../types/errors'
import { useLLMStore } from '../../store/llmStore'
import { StyledSelect } from '../shared/StyledSelect'
import * as configAPI from '../../api/config'
import type { LLMModelResponse } from '../../types/api'
import {
  dialogueNodeDataSchema,
  testNodeDataSchema,
  endNodeDataSchema,
  type DialogueNodeData,
  type TestNodeData,
  type EndNodeData,
  type Choice,
} from '../../schemas/nodeEditorSchema'
import { stableChoiceEdgeId } from '../../utils/graphEdgeBuilders'
import {
  choiceHasOpenSlot,
  countExpandedBatchNodesForChoices,
  type SlotChoice,
} from '../../utils/graphChoiceLabels'
import {
  childNodeTopLeftX,
  childNodeTopLeftY,
  GRAPH_DIALOGUE_NODE_WIDTH,
} from '../../utils/graphNodeLayout'
import { getLayoutNodeHeight } from '../../utils/dagreLayout'
import { isTextCardsWorkingLayout } from '../../utils/syncDocLayout'
import {
  estimateTextCardHeight,
  textCardChildPosition,
  textCardsDirection,
} from '../../utils/textCardLayout'
import {
  mergeNodeFormIntoStoreData,
  mergeDialogueNodeFormIntoStoreData,
  connectionFingerprintFromNodeData,
  textFingerprintFromNodeData,
  applyStoreConnectionFieldsToDialogueFormChoices,
  applyLinearNextNodeFromGraphEdges,
} from '../../utils/mergeNodeEditorForm'
import { ChoiceEditor } from './ChoiceEditor'
import { isStoreUndoField, isStoreUndoShortcut } from '../../hooks/useKeyboardShortcuts'
import { placeCaretAfterRestore } from '../../utils/restoredCaret'
import { AttributeSkillTestEditor } from './AttributeSkillTestEditor'
import { ConditionEditor } from './conditions/ConditionEditor'
import { ConnectionTargetSelect } from './ConnectionTargetSelect'
import { useEstimation } from '../../hooks/useEstimation'
import { EstimationBadge, EstimationLine } from '../estimation'
import { serializeDialogueNodesForApi } from '../../utils/dialoguePathContext'
import { composeSceneInstructions, GRAPH_DEFAULT_REPLY_INSTRUCTION } from '../../utils/sceneSheet'
import { useSceneGeneration } from '../../hooks/useSceneSheet'
import { graphGenerationSettings } from '../../utils/graphGenerationSettings'

/**
 * Undo / redo appliqué au formulaire par `reset` : le curseur du champ qui avait le focus va à la fin
 * de la zone restaurée, comme l'undo natif. Le reset regénère les lignes des choix (le `<textarea>`
 * d'une réponse est remonté) : le champ est retrouvé par son nom, après le rendu.
 */
function captureFocusedStoreUndoField(form: HTMLFormElement | null): () => void {
  const focused = document.activeElement
  if (
    !form ||
    !(focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) ||
    !focused.name ||
    !form.contains(focused) ||
    !isStoreUndoField(focused)
  ) {
    return () => {}
  }
  const { name } = focused
  const previous = focused.value
  return () => {
    setTimeout(() => {
      const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `[name="${name}"]`,
      )
      if (!field || field.value === previous) return
      if (document.activeElement !== field) field.focus({ preventScroll: true })
      placeCaretAfterRestore(field, previous)
    }, 0)
  }
}

function formValuesFromNode(
  nodeType: string,
  node: Node
): DialogueNodeData | TestNodeData | EndNodeData {
  const data = node.data
  if (nodeType === 'dialogueNode') {
    return {
      id: node.id,
      title: (data.title as string) ?? '',
      speaker: data.speaker || '',
      line: data.line || '',
      visibilityConditions: data.visibilityConditions as
        | DialogueNodeData['visibilityConditions']
        | undefined,
      choices: (data.choices || []) as Choice[],
      nextNode: data.nextNode || '',
    }
  }
  if (nodeType === 'testNode') {
    return {
      id: node.id,
      test: data.test || '',
      line: data.line || '',
      criticalFailureNode: data.criticalFailureNode || '',
      failureNode: data.failureNode || '',
      successNode: data.successNode || '',
      criticalSuccessNode: data.criticalSuccessNode || '',
    }
  }
  return { id: node.id }
}

interface NodeEditorPanelProps {
  /** Place le curseur en fin de réplique dès que le champ existe, puis appelle `onLineFocused`. */
  focusLine?: boolean
  onLineFocused?: () => void
}

export const NodeEditorPanel = memo(function NodeEditorPanel({
  focusLine = false,
  onLineFocused,
}: NodeEditorPanelProps) {
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  const selectedNode = useGraphStore(
    useShallow((s) => s.nodes.find((n) => n.id === s.selectedNodeId) ?? null)
  )
  const graphNodes = useGraphStore((s) => s.nodes)
  const {
    updateNode,
    generateFromNode,
    isGenerating,
    setSelectedNode,
    setShowDeleteNodeConfirm,
    createEmptyNode,
    addNode,
    connectNodes,
    disconnectNodes,
    duplicateNode,
    documentFieldErrors,
    clearDocumentFieldError,
  } = useGraphStore()
  const validationFieldErrors = useMemo(() => documentFieldErrors ?? [], [documentFieldErrors])
  const firstValidationFieldError = validationFieldErrors[0]
  const clearValidationFieldError = clearDocumentFieldError ?? (() => {})
  const toast = useToast()
  const [showGenerationOptions, setShowGenerationOptions] = useState(false)
  const [userInstructions, setUserInstructions] = useState('')
  // Modèle de session (barre d'état) : la liste locale part de lui et le suit quand il change.
  const sessionModel = useLLMStore((s) => s.model)
  const reasoningEffort = useLLMStore((s) => s.reasoningEffort)
  const [llmModel, setLlmModel] = useState<string>(sessionModel)
  useEffect(() => {
    setLlmModel(sessionModel)
  }, [sessionModel])
  const [availableModels, setAvailableModels] = useState<LLMModelResponse[]>([])
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null)
  /** Valeurs lues au moment de l'appel API (évite closures périmées pendant await generateFromNode). */
  const llmModelRef = useRef(llmModel)
  llmModelRef.current = llmModel
  const userInstructionsRef = useRef(userInstructions)
  userInstructionsRef.current = userInstructions
  
  // Charger les modèles disponibles
  useEffect(() => {
    configAPI.listLLMModels()
      .then((response) => {
        setAvailableModels(response.models)
      })
      .catch((err) => {
        console.error('Erreur lors du chargement des modèles:', err)
      })
  }, [])
  
  /**
   * Nœud dont les listes (choix, conditions) peuvent être montées. Montées pendant que le
   * formulaire porte encore le nœud précédent, elles se réenregistrent avec ses valeurs dès
   * qu'une écriture du store (mesure du nouveau nœud) force un rendu avant que le `reset`
   * soit appliqué : le nouveau nœud héritait alors des choix du précédent.
   */
  const [listsNodeId, setListsNodeId] = useState<string | null>(() =>
    selectedNode?.data ? selectedNodeId : null,
  )
  const listsReady = selectedNodeId != null && listsNodeId === selectedNodeId

  useEffect(() => {
    const first = firstValidationFieldError
    if (!first || first.nodeId !== selectedNodeId) return
    const el = document.querySelector(
      `[data-validation-field="${first.nodeId}::${first.field}"]`,
    )
    if (!(el instanceof HTMLElement)) return
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    const focusable = el.querySelector<HTMLElement>('input, textarea, select')
    focusable?.focus()
  }, [firstValidationFieldError, selectedNodeId, listsReady])
  
  const nodeType = selectedNode?.type || 'dialogueNode'

  const nodeFieldError = useCallback(
    (field: string): string | undefined =>
      validationFieldErrors.find(
        (e) => e.nodeId === selectedNodeId && e.field === field,
      )?.message,
    [validationFieldErrors, selectedNodeId],
  )
  
  // Déterminer le schéma selon le type de nœud
  const schema = nodeType === 'dialogueNode'
    ? dialogueNodeDataSchema
    : nodeType === 'testNode'
    ? testNodeDataSchema
    : endNodeDataSchema
  
  const form = useForm<DialogueNodeData | TestNodeData | EndNodeData>({
    resolver: zodResolver(schema),
    defaultValues: nodeType === 'dialogueNode'
      ? {
          id: selectedNode?.id || '',
          title: (selectedNode?.data?.title as string) ?? '',
          speaker: selectedNode?.data?.speaker || '',
          line: selectedNode?.data?.line || '',
          choices: (selectedNode?.data?.choices || []) as Choice[],
          nextNode: selectedNode?.data?.nextNode || '',
        }
      : nodeType === 'testNode'
      ? {
          id: selectedNode?.id || '',
          test: selectedNode?.data?.test || '',
          line: selectedNode?.data?.line || '',
          criticalFailureNode: selectedNode?.data?.criticalFailureNode || '',
          failureNode: selectedNode?.data?.failureNode || '',
          successNode: selectedNode?.data?.successNode || '',
          criticalSuccessNode: selectedNode?.data?.criticalSuccessNode || '',
        }
      : {
          id: selectedNode?.id || '',
        },
    mode: 'onChange',
  })
  
  const { register, handleSubmit, formState: { errors }, reset, watch, setValue } = form
  const speakerRegister = register('speaker')
  const lineRegister = register('line')
  const isFlushingRef = useRef(false)
  const previousSelectedNodeIdRef = useRef<string | null>(null)
  const debouncePushRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const nodeTypeRef = useRef(nodeType)
  const flushCurrentFormToStoreRef = useRef<() => void>(() => {})
  /** Dernière empreinte des champs « connexion » du nœud sélectionné (évite resync inutile + boucles). */
  const prevConnectionFingerprintRef = useRef<string>('')
  const lastSeenStoreTextRef = useRef<string>('')
  /**
   * Nœud dont le formulaire contient réellement les valeurs. La sélection peut le devancer (« Nouveau
   * nœud » sélectionné avant d'exister dans le store, démontage après un rendu sur la nouvelle
   * sélection) : un flush vers un autre nœud lui ferait hériter du texte et des choix de l'ancien.
   */
  const formNodeIdRef = useRef<string | null>(null)
  const formRef = useRef<HTMLFormElement | null>(null)
  const DEBOUNCE_MS = 100

  nodeTypeRef.current = nodeType

  const flushFormToStore = useCallback((nodeId: string, targetNodeType: string) => {
    if (formNodeIdRef.current !== nodeId) return
    const state = useGraphStore.getState()
    const node = state.nodes.find((n) => n.id === nodeId)
    if (!node?.data) return
    const formValues = form.getValues()
    let merged = mergeNodeFormIntoStoreData(
      targetNodeType,
      node.data as Record<string, unknown>,
      formValues
    )
    if (targetNodeType === 'dialogueNode') {
      merged = applyLinearNextNodeFromGraphEdges(nodeId, merged, state.edges)
    }
    if (JSON.stringify(merged) === JSON.stringify(node.data)) return
    updateNode(nodeId, { data: merged })
    // Le store porte maintenant la saisie : un undo qui suit immédiatement (CTRL+Z dans le champ)
    // doit être vu comme une écriture externe, et le formulaire se recaler sur le texte restauré.
    const written = useGraphStore.getState().nodes.find((n) => n.id === nodeId)
    if (written?.data) {
      lastSeenStoreTextRef.current = textFingerprintFromNodeData(
        targetNodeType,
        written.data as Record<string, unknown>
      )
    }
  }, [form, updateNode])

  flushCurrentFormToStoreRef.current = () => {
    const formNodeId = formNodeIdRef.current
    if (!formNodeId) return
    const formNode = useGraphStore.getState().nodes.find((n) => n.id === formNodeId)
    flushFormToStore(formNodeId, formNode?.type ?? nodeTypeRef.current)
  }

  useEffect(() => {
    return () => {
      if (debouncePushRef.current) {
        clearTimeout(debouncePushRef.current)
        debouncePushRef.current = null
      }
      flushCurrentFormToStoreRef.current()
    }
  }, [])

  // ADR-006 : pousser le formulaire vers le store à la saisie (debounce ≤ 100 ms), pas de brouillon.
  // getState() dans le callback : lecture de l'état au moment de l'exécution (après 100 ms), pas dans le render.
  const watchedValues = watch()
  useEffect(() => {
    if (!selectedNodeId) return
    if (debouncePushRef.current) clearTimeout(debouncePushRef.current)
    debouncePushRef.current = setTimeout(() => {
      debouncePushRef.current = null
      if (useGraphStore.getState().selectedNodeId !== selectedNodeId) return
      flushFormToStore(selectedNodeId, nodeType)
    }, DEBOUNCE_MS)
    return () => {
      if (debouncePushRef.current) {
        clearTimeout(debouncePushRef.current)
        debouncePushRef.current = null
      }
    }
  }, [watchedValues, selectedNodeId, nodeType, flushFormToStore])

  // Synchroniser avec le nœud sélectionné ; au changement de nœud, flusher le formulaire vers l’ancien nœud (ADR-006 : filet de sécurité)
  useEffect(() => {
    const prevId = previousSelectedNodeIdRef.current
    const currentId = selectedNodeId ?? null
    const selectionChanged = prevId !== currentId

    if (selectionChanged && prevId != null) {
      const values = form.getValues()
      const state = useGraphStore.getState()
      const prevNode = state.nodes.find((n) => n.id === prevId)
      if (prevNode?.data && formNodeIdRef.current === prevId) {
        const prevNodeType = prevNode.type ?? 'dialogueNode'
        let merged = mergeNodeFormIntoStoreData(prevNodeType, prevNode.data as Record<string, unknown>, values)
        if (prevNodeType === 'dialogueNode') {
          merged = applyLinearNextNodeFromGraphEdges(prevId, merged, state.edges)
        }
        updateNode(prevId, { data: merged })
      }
      if (debouncePushRef.current) {
        clearTimeout(debouncePushRef.current)
        debouncePushRef.current = null
      }
    }
    previousSelectedNodeIdRef.current = currentId

    const awaitingReset = currentId != null && formNodeIdRef.current !== currentId
    if ((selectionChanged || awaitingReset) && selectedNode?.data) {
      reset(formValuesFromNode(nodeType, selectedNode))
      prevConnectionFingerprintRef.current = connectionFingerprintFromNodeData(
        nodeType,
        selectedNode.data as Record<string, unknown>
      )
      formNodeIdRef.current = currentId
      setListsNodeId(currentId)
    } else if (selectionChanged) {
      prevConnectionFingerprintRef.current = ''
      formNodeIdRef.current = null
      setListsNodeId(null)
    } else if (selectedNode?.data) {
      // Écriture externe (undo, génération) : le formulaire ne suit que s'il n'a pas de saisie
      // en attente, sinon le prochain flush réécrirait l'ancien texte par-dessus le store.
      const storeText = textFingerprintFromNodeData(
        nodeType,
        selectedNode.data as Record<string, unknown>
      )
      const formText = textFingerprintFromNodeData(
        nodeType,
        form.getValues() as Record<string, unknown>
      )
      if (storeText !== formText && formText === lastSeenStoreTextRef.current) {
        const restoreCaret = captureFocusedStoreUndoField(formRef.current)
        reset(formValuesFromNode(nodeType, selectedNode))
        restoreCaret()
        prevConnectionFingerprintRef.current = connectionFingerprintFromNodeData(
          nodeType,
          selectedNode.data as Record<string, unknown>
        )
      }
    }
    lastSeenStoreTextRef.current = selectedNode?.data
      ? textFingerprintFromNodeData(nodeType, selectedNode.data as Record<string, unknown>)
      : ''
  }, [selectedNodeId, selectedNode, nodeType, reset, form, updateNode])

  const lineFieldRef = useRef<HTMLTextAreaElement | null>(null)
  const hasLineField = selectedNode != null && (nodeType === 'dialogueNode' || nodeType === 'testNode')
  useEffect(() => {
    if (!focusLine || !hasLineField) return
    const field = lineFieldRef.current
    if (!field) return
    field.focus()
    const end = field.value.length
    field.setSelectionRange(end, end)
    onLineFocused?.()
  }, [focusLine, hasLineField, onLineFocused])

  // Même nœud sélectionné : le store peut mettre à jour les connexions (génération, edges) sans resélection.
  useEffect(() => {
    if (!selectedNodeId || !selectedNode?.data) return
    if (formNodeIdRef.current !== selectedNodeId) return
    const fp = connectionFingerprintFromNodeData(
      nodeType,
      selectedNode.data as Record<string, unknown>
    )
    if (fp === prevConnectionFingerprintRef.current) return
    if (debouncePushRef.current) {
      clearTimeout(debouncePushRef.current)
      debouncePushRef.current = null
    }
    prevConnectionFingerprintRef.current = fp
    if (nodeType === 'testNode') {
      const d = selectedNode.data as Record<string, unknown>
      setValue('criticalFailureNode', (d.criticalFailureNode as string) || '', { shouldDirty: false })
      setValue('failureNode', (d.failureNode as string) || '', { shouldDirty: false })
      setValue('successNode', (d.successNode as string) || '', { shouldDirty: false })
      setValue('criticalSuccessNode', (d.criticalSuccessNode as string) || '', { shouldDirty: false })
      return
    }
    if (nodeType === 'dialogueNode') {
      const storeChoices = (selectedNode.data.choices || []) as Choice[]
      const formChoices = (form.getValues() as DialogueNodeData).choices || []
      const merged = applyStoreConnectionFieldsToDialogueFormChoices(storeChoices, formChoices)
      setValue('choices', merged, { shouldDirty: false })
      setValue('nextNode', (selectedNode.data.nextNode as string) || '', { shouldDirty: false })
      setValue(
        'visibilityConditions',
        (selectedNode.data.visibilityConditions as DialogueNodeData['visibilityConditions']) ??
          undefined,
        { shouldDirty: false },
      )
    }
  }, [selectedNodeId, selectedNode, nodeType, form, setValue])

  const onSubmit = useCallback((data: DialogueNodeData | TestNodeData | EndNodeData) => {
    if (!selectedNodeId || formNodeIdRef.current !== selectedNodeId) return
    if (nodeType === 'dialogueNode') {
      const line = (data as DialogueNodeData).line ?? ''
      if (typeof line === 'string' && line.trim() === '') {
        toast('Nœud vide - ajouter du texte', 'warning')
      }
    }
    const st = useGraphStore.getState()
    const liveNode = st.nodes.find((n) => n.id === selectedNodeId)
    let merged = mergeNodeFormIntoStoreData(
      nodeType,
      (liveNode?.data as Record<string, unknown> | undefined) ?? {},
      data
    )
    if (nodeType === 'dialogueNode' && selectedNodeId) {
      merged = applyLinearNextNodeFromGraphEdges(selectedNodeId, merged, st.edges)
    }
    updateNode(selectedNodeId, {
      data: merged,
    })
    if (!isFlushingRef.current) {
      useGraphViewStore.getState().requestSave()
    }
  }, [selectedNodeId, nodeType, updateNode, toast])

  const flushRequested = useGraphViewStore((s) => s.flushRequested)
  useEffect(() => {
    if (!flushRequested) return
    isFlushingRef.current = true
    form.handleSubmit(onSubmit)()
      .then(() => { useGraphViewStore.getState().confirmFlush() })
      .catch(() => { useGraphViewStore.getState().confirmFlush() })
      .finally(() => { isFlushingRef.current = false })
  }, [flushRequested, form, onSubmit])
  
  const handleDelete = () => {
    if (!selectedNodeId) return
    setShowDeleteNodeConfirm(true)
  }

  const handleDuplicate = () => {
    if (!selectedNodeId) return
    duplicateNode(selectedNodeId)
  }
  
  // Handler pour générer la suite (nextNode)
  const handleGenerateNext = useCallback(async () => {
    if (!selectedNodeId) {
      toast('Aucun nœud sélectionné', 'warning')
      return
    }
    
    // Vérifier si le nœud a des choix : en mode nextNode, il faut sélectionner au moins un choix
    const nodeChoices = selectedNode?.data?.choices || []
    if (nodeChoices.length > 0) {
      // Si le nœud a des choix, il faut utiliser le panneau AIGenerationPanel pour sélectionner un choix
      toast('Ce nœud a des choix. Utilisez le bouton "Générer la suite avec l\'IA" pour sélectionner un choix spécifique.', 'warning')
      return
    }
    
    try {
      // Si les instructions sont vides, on utilisera un texte par défaut côté backend
      const finalInstructions =
        userInstructionsRef.current.trim() || GRAPH_DEFAULT_REPLY_INSTRUCTION
      const generationResult = await generateFromNode(
        selectedNodeId,
        finalInstructions,
        {
          llm_model_identifier: llmModelRef.current,
          choices_mode: 'capped',
        }
      )
      
      toast('Nœud généré avec succès', 'success', 2000)
      
      if (generationResult.nodeId) {
        setSelectedNode(generationResult.nodeId)
        useGraphViewStore.getState().focusNode(generationResult.nodeId)
      }
      
      setShowGenerationOptions(false)
      setUserInstructions('')
    } catch (err) {
      toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
    }
  }, [selectedNodeId, selectedNode?.data?.choices, generateFromNode, setSelectedNode, toast])

  /** Créer un nœud vide et le lier comme cible du choix (panneau Détails, par choix). */
  const handleCreateEmptyNodeForChoice = useCallback((choiceIndex: number) => {
    if (!selectedNodeId || !selectedNode) return
    const formData = form.getValues() as DialogueNodeData
    if (nodeType === 'dialogueNode') {
      const mergedData = mergeDialogueNodeFormIntoStoreData(
        selectedNode.data as Record<string, unknown>,
        formData
      )
      updateNode(selectedNodeId, { data: mergedData })
    }
    const state = useGraphStore.getState()
    const parentAfterSync = state.nodes.find((n) => n.id === selectedNodeId)
    const choices = (parentAfterSync?.data?.choices || []) as Choice[]
    const currentChoice = choices[choiceIndex]
    const oldTargetNode = currentChoice?.targetNode
    const stableId = (currentChoice as Choice & { choiceId?: string })?.choiceId ?? `__idx_${choiceIndex}`
    const oldEdgeId = stableChoiceEdgeId(selectedNodeId, stableId)
    const replacesExistingEdge =
      Boolean(oldTargetNode) &&
      oldTargetNode !== 'END' &&
      state.edges.some((e) => e.id === oldEdgeId)
    const pos = parentAfterSync?.position ?? selectedNode.position
    const parentNode = parentAfterSync ?? selectedNode
    // Cartes de la scène : dans la direction enregistrée (`nodesLRDirection`), frères
    // existants à leur hauteur estimée, la nouvelle carte vide à la sienne.
    const position = isTextCardsWorkingLayout(state.layout)
      ? textCardChildPosition({
          parent: { ...parentNode, position: pos },
          siblingIndex: choiceIndex,
          siblingHeights: choices.map((choice, index) => {
            const existing =
              index === choiceIndex
                ? undefined
                : state.nodes.find((n) => n.id === choice?.targetNode)
            return estimateTextCardHeight(existing ?? { data: {} })
          }),
          spacingMode: state.layoutSpacingMode,
          direction: textCardsDirection(state.layout),
        })
      : {
          x: childNodeTopLeftX({
            parentX: pos.x,
            parentWidth: GRAPH_DIALOGUE_NODE_WIDTH,
            childWidth: GRAPH_DIALOGUE_NODE_WIDTH,
            siblingIndex: choiceIndex,
            siblingCount: Math.max(choices.length, 1),
          }),
          y: childNodeTopLeftY({
            parentY: pos.y,
            parentHeight: getLayoutNodeHeight(parentNode),
          }),
        }
    const node = createEmptyNode(position)
    state.runAsSingleUndoStep(() => {
      if (replacesExistingEdge) disconnectNodes(oldEdgeId)
      addNode(node)
      connectNodes(selectedNodeId, node.id, choiceIndex)
    })
    setSelectedNode(node.id)
  }, [selectedNodeId, selectedNode, nodeType, form, updateNode, createEmptyNode, addNode, connectNodes, disconnectNodes, setSelectedNode])
  
  // Handler pour générer pour un choix spécifique
  const handleGenerateForChoice = useCallback(async (choiceIndex: number) => {
    if (!selectedNodeId) return
    
    // Si pas d'instructions, utiliser un prompt par défaut
    const instructions =
      userInstructionsRef.current.trim() || 'Continue la conversation de manière naturelle'
    
    try {
      const generationResult = await generateFromNode(
        selectedNodeId,
        instructions,
        {
          llm_model_identifier: llmModelRef.current,
          target_choice_index: choiceIndex,
          choices_mode: 'capped',
        }
      )
      
      toast('Nœud généré avec succès', 'success', 2000)
      
      if (generationResult.nodeId) {
        setSelectedNode(generationResult.nodeId)
        useGraphViewStore.getState().focusNode(generationResult.nodeId)
      }
      
      setShowGenerationOptions(false)
      setUserInstructions('')
    } catch (err) {
      toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
    }
  }, [selectedNodeId, generateFromNode, setSelectedNode, toast])

  /** Génération depuis le TestNode sélectionné : on envoie son id, le backend renvoie les connexions avec ce même id. */
  const handleGenerateFromTestNode = useCallback(async () => {
    if (!selectedNodeId) return
    const instructions =
      userInstructionsRef.current.trim() || 'Continue la conversation de manière naturelle'
    try {
      const generationResult = await generateFromNode(selectedNodeId, instructions, {
        llm_model_identifier: llmModelRef.current,
        choices_mode: 'capped',
      })
      toast('Nœud généré avec succès', 'success', 2000)
      if (generationResult.nodeId) {
        setSelectedNode(generationResult.nodeId)
        useGraphViewStore.getState().focusNode(generationResult.nodeId)
      }
      setShowGenerationOptions(false)
      setUserInstructions('')
    } catch (err) {
      toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
    }
  }, [selectedNodeId, generateFromNode, setSelectedNode, toast])

  // Handler pour générer pour tous les choix
  const handleGenerateAllChoices = useCallback(async () => {
    if (!selectedNodeId) {
      toast('Aucun nœud sélectionné', 'warning')
      return
    }
    
    try {
      // Si les instructions sont vides, on utilisera un texte par défaut côté backend
      const finalInstructions =
        userInstructionsRef.current.trim() || GRAPH_DEFAULT_REPLY_INSTRUCTION

      const st = useGraphStore.getState()
      const dialogueParent = st.nodes.find((n) => n.id === selectedNodeId)
      const batchTotal = countExpandedBatchNodesForChoices(
        dialogueParent?.data?.choices as SlotChoice[] | undefined
      )
      if (batchTotal > 0) {
        setBatchProgress({ current: 0, total: batchTotal })
      }

      const generationResult = await generateFromNode(
        selectedNodeId,
        finalInstructions,
        {
          llm_model_identifier: llmModelRef.current,
          generate_all_choices: true,
          choices_mode: 'capped',
          onBatchProgress: (current: number, total: number) => {
            setBatchProgress({ current, total })
          },
        }
      )
      
      toast('Nœuds générés avec succès', 'success', 2000)
      
      if (generationResult.nodeId) {
        setSelectedNode(generationResult.nodeId)
        useGraphViewStore.getState().focusNode(generationResult.nodeId)
      }
      
      setShowGenerationOptions(false)
      setUserInstructions('')
    } catch (err) {
      toast(`Erreur lors de la génération: ${getErrorMessage(err)}`, 'error')
    } finally {
      setBatchProgress(null)
    }
  }, [selectedNodeId, generateFromNode, setSelectedNode, toast])

  // Hooks appelés unconditionnellement pour respecter les Rules of Hooks (ordre stable entre rendus).
  const choices = watch('choices') as Choice[] | undefined

  const sceneGeneration = useSceneGeneration(selectedNodeId)
  const graphEstimateRequest = useMemo(() => {
    if (!selectedNodeId || !selectedNode) return null
    return {
      parent_node_id: selectedNodeId,
      parent_node_content: (selectedNode.data ?? {}) as Record<string, unknown>,
      user_instructions: composeSceneInstructions(
        sceneGeneration.brief,
        userInstructions.trim() || GRAPH_DEFAULT_REPLY_INSTRUCTION,
      ),
      context_selections: sceneGeneration.contextSelections as unknown as Record<string, unknown>,
      llm_model_identifier: llmModel,
      dialogue_nodes: serializeDialogueNodesForApi(graphNodes),
      npc_speaker_id: sceneGeneration.npcSpeakerId,
      player_character_id: sceneGeneration.playerCharacterId,
      narrative_tags: sceneGeneration.narrativeTags,
      author_profile: sceneGeneration.authorProfile,
      ...graphGenerationSettings({
        maxContextTokens: sceneGeneration.maxContextTokens,
        model: llmModel,
        reasoningEffort,
      }),
    }
  }, [selectedNodeId, selectedNode, userInstructions, sceneGeneration, llmModel, reasoningEffort, graphNodes])
  const { result: estimationResult, state: estimationState, error: estimationError, runEstimate, budgetExceeded, budgetWarning90 } = useEstimation({
    type: 'graph',
    request: graphEstimateRequest,
  })
  const openChoices = ((choices || []) as SlotChoice[]).filter(choiceHasOpenSlot)
  const offersBatch = openChoices.length > 1
  const batchNodeTotal = countExpandedBatchNodesForChoices(openChoices)
  // Le lot paie un appel par emplacement vide : c'est une autre estimation que celle d'un nœud.
  const batchEstimateRequest = useMemo(
    () =>
      showGenerationOptions && offersBatch && graphEstimateRequest
        ? { ...graphEstimateRequest, generate_all_choices: true }
        : null,
    [showGenerationOptions, offersBatch, graphEstimateRequest],
  )
  const batchEstimation = useEstimation({ type: 'graph', request: batchEstimateRequest })
  const batchDisabled = isGenerating || budgetExceeded || batchEstimation.budgetExceeded

  if (!selectedNode) {
    return (
      <div
        style={{
          padding: '2rem 1rem',
          textAlign: 'center',
          color: theme.text.secondary,
        }}
      >
        Sélectionnez un nœud dans le graphe pour l'éditer
      </div>
    )
  }

  return (
    <FormProvider {...form}>
      <form
        ref={formRef}
        onSubmit={handleSubmit(onSubmit)}
        onKeyDown={(event) => {
          // Passe avant l'écouteur global qui applique l'undo : la saisie en attente (debounce)
          // entre d'abord dans le store, pour être annulée avec sa rafale.
          if (!isStoreUndoShortcut(event) || !isStoreUndoField(event.target)) return
          if (debouncePushRef.current) {
            clearTimeout(debouncePushRef.current)
            debouncePushRef.current = null
          }
          flushCurrentFormToStoreRef.current()
        }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          height: '100%',
          overflow: 'auto',
        }}
      >
        {/* ID du nœud (readonly, stable) */}
        <div>
          <label style={readonlyFieldLabelStyle()}>ID (stable)</label>
          <input
            type="text"
            {...register('id')}
            readOnly
            style={{
              ...readonlyFieldInputStyle(),
              fontFamily: 'monospace',
            }}
          />
        </div>

        {/* Titre (éditable, pour dialogueNode) */}
        {nodeType === 'dialogueNode' && (
          <div>
            <label style={editableFieldLabelStyle()}>Titre</label>
            <input
              type="text"
              {...register('title')}
              data-store-undo
              placeholder="Libellé du nœud (affichage)"
              style={editableFieldInputStyle()}
            />
          </div>
        )}

        {/* Type de nœud */}
        <div>
          <label style={readonlyFieldLabelStyle()}>Type</label>
          <input type="text" value={nodeType} readOnly style={readonlyFieldInputStyle()} />
        </div>
        
        {/* Speaker (pour dialogue nodes) */}
        {nodeType === 'dialogueNode' && (
          <div>
            <label style={editableFieldLabelStyle()}>Speaker</label>
            <input
              type="text"
              {...speakerRegister}
              data-store-undo
              onChange={(e) => {
                void speakerRegister.onChange(e)
                if (selectedNodeId) clearValidationFieldError(selectedNodeId, 'speaker')
              }}
              placeholder="Nom du personnage"
              aria-invalid={Boolean(nodeFieldError('speaker'))}
              style={{
                ...editableFieldInputStyle(),
                border: `1px solid ${fieldErrorBorder(
                  Boolean(nodeFieldError('speaker') || (errors as FieldErrors<DialogueNodeData>).speaker),
                  (errors as FieldErrors<DialogueNodeData>).speaker
                    ? theme.state.error.border
                    : theme.border.secondary,
                )}`,
              }}
            />
            <InlineFieldError message={nodeFieldError('speaker')} />
          </div>
        )}
        
        {/* Line (dialogue) */}
        {(nodeType === 'dialogueNode' || nodeType === 'testNode') && (
          <div>
            <label style={editableFieldLabelStyle()}>Dialogue</label>
            <textarea
              {...lineRegister}
              data-store-undo
              ref={(el) => {
                lineRegister.ref(el)
                lineFieldRef.current = el
              }}
              onChange={(e) => {
                void lineRegister.onChange(e)
                if (selectedNodeId) clearValidationFieldError(selectedNodeId, 'line')
              }}
              placeholder="Texte du dialogue..."
              rows={9}
              aria-invalid={Boolean(nodeFieldError('line'))}
              style={{
                ...editableFieldTextareaStyle('9rem'),
                border: `1px solid ${fieldErrorBorder(
                  Boolean(nodeFieldError('line') || (errors as FieldErrors<DialogueNodeData>).line),
                  (errors as FieldErrors<DialogueNodeData>).line
                    ? theme.state.error.border
                    : theme.border.secondary,
                )}`,
              }}
            />
            <InlineFieldError message={nodeFieldError('line')} />
          </div>
        )}

        {/* Conséquences (nœuds générés avec flag) */}
        {nodeType === 'dialogueNode' &&
          selectedNodeId &&
          (Boolean(
            (selectedNode?.data as { consequences?: { flag?: string } } | undefined)?.consequences
              ?.flag,
          ) ||
            nodeFieldError('consequences.flag')) && (
            <div>
              <label style={editableFieldLabelStyle()}>Flag (conséquences)</label>
              <input
                type="text"
                defaultValue={
                  (selectedNode?.data as { consequences?: { flag?: string } })?.consequences
                    ?.flag ?? ''
                }
                onBlur={(e) => {
                  const flag = e.target.value.trim()
                  updateNode(selectedNodeId, {
                    data: {
                      consequences: {
                        ...((selectedNode?.data as {
                          consequences?: { flag?: string; description?: string }
                        })?.consequences ?? { flag: '' }),
                        flag,
                      },
                    },
                  })
                  clearValidationFieldError(selectedNodeId, 'consequences.flag')
                }}
                placeholder="FLAG_NOM_EN_MAJUSCULES"
                aria-invalid={Boolean(nodeFieldError('consequences.flag'))}
                style={{
                  ...editableFieldInputStyle(),
                  fontFamily: 'monospace',
                  border: `1px solid ${fieldErrorBorder(
                    Boolean(nodeFieldError('consequences.flag')),
                    theme.border.secondary,
                  )}`,
                }}
              />
              <InlineFieldError message={nodeFieldError('consequences.flag')} />
            </div>
          )}

        {/* Story 9.2 — conditions de visibilité (nœud) */}
        {nodeType === 'dialogueNode' && listsReady && (
          <ConditionEditor variant="node" />
        )}
        
        {/* Test (pour test nodes) */}
        {nodeType === 'testNode' && (
          <div>
            <label
              style={{
                display: 'block',
                marginBottom: '0.5rem',
                fontSize: remSize('accent'),
                fontWeight: 'bold',
                color: theme.text.primary,
              }}
            >
              Test d'attribut *
            </label>
            <Controller
              name="test"
              control={form.control}
              rules={{ required: true }}
              render={({ field }) => (
                <AttributeSkillTestEditor
                  value={field.value}
                  onChange={(next) => field.onChange(next ?? '')}
                  apiErrorMessage={nodeFieldError('test')}
                  onClearApiError={() => {
                    if (selectedNodeId) clearValidationFieldError(selectedNodeId, 'test')
                  }}
                  validationFieldKey={
                    selectedNodeId ? `${selectedNodeId}::test` : undefined
                  }
                  autoFocus={
                    firstValidationFieldError?.nodeId === selectedNodeId &&
                    firstValidationFieldError?.field === 'test'
                  }
                />
              )}
            />
            {(errors as FieldErrors<TestNodeData>).test && (
              <div style={{ marginTop: '0.25rem', fontSize: remSize('caption'), color: theme.state.error.color }}>
                {(errors as FieldErrors<TestNodeData>).test?.message}
              </div>
            )}
          </div>
        )}
        
        {/* Résultats de test (pour test nodes) */}
        {nodeType === 'testNode' && selectedNodeId && (
          <div style={{ marginBottom: '0.75rem', padding: '0.75rem', backgroundColor: theme.background.secondary, borderRadius: 6, border: `1px solid ${theme.border.primary}` }}>
            <h5 style={{ margin: '0 0 0.75rem 0', fontSize: remSize('accent'), fontWeight: 'bold', color: theme.text.primary }}>
              Connexions de test
            </h5>
            <ConnectionTargetSelect
              variant="testHandle"
              testSourceNodeId={selectedNodeId}
              handle="critical-failure"
              label="Échec critique"
              value={watch('criticalFailureNode') as string | undefined}
              data-testid="panel-test-cf"
            />
            <ConnectionTargetSelect
              variant="testHandle"
              testSourceNodeId={selectedNodeId}
              handle="failure"
              label="Échec"
              value={watch('failureNode') as string | undefined}
              data-testid="panel-test-f"
            />
            <ConnectionTargetSelect
              variant="testHandle"
              testSourceNodeId={selectedNodeId}
              handle="success"
              label="Réussite"
              value={watch('successNode') as string | undefined}
              data-testid="panel-test-s"
            />
            <ConnectionTargetSelect
              variant="testHandle"
              testSourceNodeId={selectedNodeId}
              handle="critical-success"
              label="Réussite critique"
              value={watch('criticalSuccessNode') as string | undefined}
              data-testid="panel-test-cs"
            />
          </div>
        )}

        {/* Raccourci génération pour TestNode : on envoie l’id du TestNode, le backend renvoie les connexions avec ce même id. */}
        {nodeType === 'testNode' && selectedNodeId && (
          <div
            style={{
              padding: '1rem',
              backgroundColor: theme.background.secondary,
              borderRadius: 6,
              border: `1px solid ${theme.border.primary}`,
            }}
          >
            <h3 style={{ margin: 0, marginBottom: '0.75rem', fontSize: remSize('section'), fontWeight: 'bold', color: theme.text.primary }}>
              Génération IA
            </h3>
            <button
              type="button"
              data-testid="generate-from-test-node"
              onClick={() => handleGenerateFromTestNode()}
              disabled={isGenerating}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: 'none',
                borderRadius: 4,
                backgroundColor: theme.button.primary.background,
                color: theme.button.primary.color,
                cursor: isGenerating ? 'not-allowed' : 'pointer',
                fontSize: remSize('body'),
                fontWeight: 'bold',
                opacity: isGenerating ? 0.7 : 1,
              }}
            >
              {isGenerating ? 'Génération...' : 'Générer la suite pour ce test'}
            </button>
          </div>
        )}
        
        {nodeType === 'dialogueNode' && selectedNodeId && !(watch('choices') as Choice[] | undefined)?.length && (
          <ConnectionTargetSelect
            variant="nextNode"
            dialogueNodeId={selectedNodeId}
            label="Nœud suivant"
            value={(watch('nextNode') as string | undefined) || undefined}
            data-testid="connection-target-next-node"
          />
        )}

        {/* Choix (pour dialogue nodes) */}
        {nodeType === 'dialogueNode' && listsReady && (
          <ChoicesEditor
            onGenerateForChoice={handleGenerateForChoice}
            onCreateEmptyNodeForChoice={handleCreateEmptyNodeForChoice}
          />
        )}
        
        {/* Section Génération IA */}
        {nodeType === 'dialogueNode' && (
          <div
            style={{
              padding: '1rem',
              backgroundColor: theme.background.secondary,
              borderRadius: 6,
              border: `1px solid ${theme.border.primary}`,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 style={{ margin: 0, fontSize: remSize('section'), fontWeight: 'bold', color: theme.text.primary }}>
                Génération IA
              </h3>
              <button
                type="button"
                onClick={() => setShowGenerationOptions(!showGenerationOptions)}
                style={{
                  padding: '0.5rem 0.75rem',
                  border: `1px solid ${theme.border.primary}`,
                  borderRadius: 4,
                  backgroundColor: showGenerationOptions ? theme.button.primary.background : theme.button.default.background,
                  color: showGenerationOptions ? theme.button.primary.color : theme.button.default.color,
                  cursor: 'pointer',
                  fontSize: remSize('small'),
                }}
              >
                {showGenerationOptions ? 'Masquer' : 'Afficher'}
              </button>
            </div>
            
            {showGenerationOptions && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {/* Instructions */}
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: remSize('accent'), fontWeight: 'bold', color: theme.text.primary }}>
                    Instructions pour la génération
                  </label>
                  <textarea
                    value={userInstructions}
                    onChange={(e) => setUserInstructions(e.target.value)}
                    placeholder="Décrivez ce que vous voulez générer..."
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      border: `1px solid ${theme.border.primary}`,
                      borderRadius: 4,
                      backgroundColor: theme.background.tertiary,
                      color: theme.text.primary,
                      fontSize: remSize('body'),
                      fontFamily: 'inherit',
                      resize: 'vertical',
                    }}
                  />
                </div>
                
                {/* Modèle LLM */}
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: remSize('accent'), fontWeight: 'bold', color: theme.text.primary }}>
                    Modèle LLM
                  </label>
                  <StyledSelect
                    value={llmModel}
                    onChange={(e) => setLlmModel(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      border: `1px solid ${theme.border.primary}`,
                      borderRadius: 4,
                      backgroundColor: theme.background.tertiary,
                      color: theme.text.primary,
                      fontSize: remSize('body'),
                    }}
                  >
                    {availableModels.map((model, index) => (
                      <option key={`${model.model_identifier}-${index}-${model.display_name || ''}`} value={model.model_identifier}>
                        {model.display_name || model.model_identifier}
                      </option>
                    ))}
                  </StyledSelect>
                </div>
                
                {/* Estimation unifiée (même composant que panneau Générer nœud) */}
                {graphEstimateRequest && (
                  <EstimationBadge
                    result={estimationResult}
                    state={estimationState}
                    error={estimationError}
                    onEstimate={runEstimate}
                    budgetExceeded={budgetExceeded}
                    budgetWarning90={budgetWarning90}
                    showWhenIdle={true}
                  />
                )}
                
                {/* Boutons de génération */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {/* Bouton "Générer la suite" (nextNode) */}
                  <button
                    type="button"
                    onClick={handleGenerateNext}
                    disabled={isGenerating || budgetExceeded}
                    style={{
                      width: '100%',
                      padding: '0.75rem',
                      border: 'none',
                      borderRadius: 4,
                      backgroundColor: theme.button.primary.background,
                      color: theme.button.primary.color,
                      cursor: isGenerating || budgetExceeded ? 'not-allowed' : 'pointer',
                      opacity: isGenerating || budgetExceeded ? 0.6 : 1,
                      fontSize: remSize('body'),
                      fontWeight: 'bold',
                    }}
                  >
                    {isGenerating ? 'Génération...' : 'Générer la suite (nextNode)'}
                  </button>
                  
                  {/* Bouton "Générer pour tous les choix" si plusieurs choix ont une suite à écrire */}
                  {offersBatch && (
                    <>
                      <button
                        type="button"
                        onClick={handleGenerateAllChoices}
                        disabled={batchDisabled}
                        style={{
                          width: '100%',
                          padding: '0.75rem',
                          border: `1px solid ${theme.border.primary}`,
                          borderRadius: 4,
                          backgroundColor: theme.button.default.background,
                          color: theme.button.default.color,
                          cursor: batchDisabled ? 'not-allowed' : 'pointer',
                          opacity: batchDisabled ? 0.6 : 1,
                          fontSize: remSize('body'),
                        }}
                      >
                        {isGenerating
                          ? batchProgress?.total
                            ? `Génération ${batchProgress.current}/${batchProgress.total}...`
                            : 'Génération batch...'
                          : `Générer pour tous les choix (${openChoices.length} choix → ${batchNodeTotal} nœud${batchNodeTotal > 1 ? 's' : ''})`}
                      </button>
                      <EstimationLine
                        testId="batch-estimate"
                        label="Coût du lot"
                        result={batchEstimation.result}
                        state={batchEstimation.state}
                        error={batchEstimation.error}
                        budgetExceeded={batchEstimation.budgetExceeded}
                        budgetWarning90={batchEstimation.budgetWarning90}
                      />
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        
        {/* Actions */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginTop: 'auto',
            paddingTop: '1rem',
          }}
        >
          <button
            type="button"
            onClick={handleDuplicate}
            style={{
              padding: '0.75rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: 4,
              backgroundColor: theme.button.default.background,
              color: theme.text.primary,
              cursor: 'pointer',
              fontSize: remSize('body'),
              fontWeight: 'bold',
            }}
            title="Dupliquer ce nœud"
            aria-label="Dupliquer ce nœud"
          >
            Dupliquer
          </button>
          
          <button
            type="button"
            onClick={handleDelete}
            style={{
              padding: '0.75rem',
              border: `1px solid ${theme.state.error.border}`,
              borderRadius: 4,
              backgroundColor: theme.state.error.background,
              color: theme.state.error.color,
              cursor: 'pointer',
              fontSize: remSize('body'),
              fontWeight: 'bold',
            }}
            title="Supprimer ce nœud"
            aria-label="Supprimer le nœud"
          >
            Supprimer
          </button>
        </div>
      </form>
    </FormProvider>
  )
})

/**
 * Composant interne pour gérer les choix avec useFieldArray.
 */
interface ChoicesEditorProps {
  onGenerateForChoice?: (choiceIndex: number) => void
  onCreateEmptyNodeForChoice?: (choiceIndex: number) => void
}

function ChoicesEditor({ onGenerateForChoice, onCreateEmptyNodeForChoice }: ChoicesEditorProps) {
  const { control, getValues } = useFormContext<DialogueNodeData>()
  const selectedNodeId = useGraphStore((s) => s.selectedNodeId)
  const updateNode = useGraphStore((s) => s.updateNode)
  const documentFieldErrors = useGraphStore((s) => s.documentFieldErrors ?? [])
  const clearDocumentFieldError = useGraphStore((s) => s.clearDocumentFieldError ?? (() => {}))
  const selectedNode = useGraphStore(
    useShallow((s) => s.nodes.find((n) => n.id === s.selectedNodeId) ?? null)
  )
  const choicesFieldError = documentFieldErrors.find(
    (e) => e.nodeId === selectedNodeId && e.field === 'choices',
  )?.message
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'choices',
  })
  
  // Handler pour supprimer un choix et synchroniser avec le store
  const handleRemoveChoice = useCallback((index: number) => {
    if (!selectedNodeId || !selectedNode) return
    
    const storeChoices = (selectedNode.data?.choices || []) as Choice[]
    if (index < 0 || index >= storeChoices.length) return
    
    // Obtenir les données du formulaire avant suppression
    const formData = getValues() as DialogueNodeData
    
    // Supprimer le choix du tableau des choix du store
    const updatedChoices = storeChoices.filter((_, i) => i !== index)
    
    // Construire les données mises à jour en fusionnant les données du formulaire avec les choix mis à jour
    // (pour préserver les champs du formulaire comme line, speaker, etc.)
    const updatedData: DialogueNodeData = {
      ...formData,
      choices: updatedChoices.map((sc, i) => {
        // Fusionner avec les données du formulaire pour les choix restants
        const formChoice = formData.choices?.[i < index ? i : i + 1] // Décaler l'index si après l'index supprimé
        const storeText =
          typeof (sc as { text?: string }).text === 'string' ? (sc as { text?: string }).text : ''
        const formText = formChoice?.text?.trim() ? formChoice.text : ''
        return {
          ...(formChoice || {}),
          text: formText || storeText || 'Choix',
          // Préserver les champs de connexion du store
          targetNode: sc.targetNode,
          testCriticalFailureNode: sc.testCriticalFailureNode,
          testFailureNode: sc.testFailureNode,
          testSuccessNode: sc.testSuccessNode,
          testCriticalSuccessNode: sc.testCriticalSuccessNode,
          // Préserver choiceId si présent
          choiceId: (sc as Choice & { choiceId?: string })?.choiceId ?? formChoice?.choiceId,
          visibilityConditions:
            (sc as Choice).visibilityConditions ?? formChoice?.visibilityConditions,
        }
      }),
    }
    
    // Mettre à jour le nœud dans le store avec les choix mis à jour
    // updateNode gérera automatiquement la suppression des TestNodes associés si nécessaire
    updateNode(selectedNodeId, {
      data: {
        ...selectedNode.data,
        ...updatedData,
      },
    })
    
    // Supprimer le choix du formulaire après la mise à jour du store
    remove(index)
    clearDocumentFieldError(selectedNodeId, 'choices')
  }, [selectedNodeId, selectedNode, remove, getValues, updateNode, clearDocumentFieldError])
  
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <label
          style={{
            display: 'block',
            fontSize: remSize('accent'),
            fontWeight: 'bold',
            color: theme.text.primary,
          }}
        >
          Choix ({fields.length})
        </label>
        <button
          type="button"
          onClick={() => {
            append({ text: '', targetNode: 'END' })
            if (selectedNodeId) clearDocumentFieldError(selectedNodeId, 'choices')
          }}
          style={{
            padding: '0.5rem 0.75rem',
            border: `1px solid ${theme.border.primary}`,
            borderRadius: 4,
            backgroundColor: theme.button.default.background,
            color: theme.button.default.color,
            cursor: 'pointer',
            fontSize: remSize('small'),
          }}
        >
          + Ajouter un choix
        </button>
      </div>

      <InlineFieldError message={choicesFieldError} />
      
      {fields.length === 0 ? (
        <div
          style={{
            padding: '1rem',
            backgroundColor: theme.background.panel,
            borderRadius: 4,
            border: `1px dashed ${fieldErrorBorder(Boolean(choicesFieldError), theme.border.primary)}`,
            textAlign: 'center',
            color: theme.text.secondary,
            fontSize: remSize('body'),
          }}
        >
          Aucun choix. Cliquez sur "Ajouter un choix" pour en créer un.
        </div>
      ) : (
        fields.map((field, index) =>
          selectedNodeId ? (
            <ChoiceEditor
              key={field.id}
              dialogueNodeId={selectedNodeId}
              choiceIndex={index}
              onRemove={fields.length > 1 ? () => handleRemoveChoice(index) : undefined}
              onGenerateForChoice={onGenerateForChoice}
              onCreateEmptyNodeForChoice={onCreateEmptyNodeForChoice}
            />
          ) : null
        )
      )}
    </div>
  )
}
